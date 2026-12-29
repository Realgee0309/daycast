"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TEMPLATES, templateById } from "@/engine/templates";
import type { DaycastModel } from "@/engine/model";
import { validateModel } from "@/engine/model";
import type { SimulationResult } from "@/engine/simulate";
import { ResultsView, downloadReport } from "@/components/ResultsView";
import { ModelBuilder } from "@/components/ModelBuilder";

type Tab = "models" | "edit" | "results" | "compare" | "data" | "team" | "plan" | "alerts";

interface Me {
  user: { name: string; email: string };
  currency: string;
  plan: { id: string; name: string; models: number; trials: number; advanced: boolean; seats: number };
  usage: { models: number };
  payments: { card: string; mpesa: string };
}

interface Prediction {
  id: string;
  label: string;
  predicted: number;
  actual: number | null;
}

export default function WorkspacePage() {
  const [tab, setTab] = useState<Tab>("models");
  const [me, setMe] = useState<Me | null>(null);
  const [models, setModels] = useState<{ id: string; name: string; sample: boolean; body: DaycastModel }[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DaycastModel | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [compare, setCompare] = useState<SimulationResult | null>(null);
  const [analysis, setAnalysis] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const meRes = await fetch("/api/me", { credentials: "include" });
    if (meRes.status === 401) {
      window.location.href = "/login";
      return;
    }
    setMe(await meRes.json());
    const list = await fetch("/api/models", { credentials: "include" }).then((r) => r.json());
    setModels(list.models ?? []);
  }

  useEffect(() => {
    refresh().catch(() => setError("Could not open the workspace."));
  }, []);

  async function api(path: string, init?: RequestInit) {
    setError("");
    setMessage("");
    const response = await fetch(path, { credentials: "include", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Request failed.");
    return body;
  }

  async function createFrom(templateId: string) {
    const model = templateById(templateId);
    if (!model) return;
    try {
      const saved = await api("/api/models", { method: "POST", body: JSON.stringify({ model }) });
      await refresh();
      setCurrentId(saved.id);
      setDraft(model);
      setTab("edit");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    }
  }

  async function saveDraft() {
    if (!draft) return;
    const issues = validateModel(draft);
    if (issues.length) {
      setError(issues[0].message);
      return;
    }
    try {
      if (currentId) await api(`/api/models/${currentId}`, { method: "PUT", body: JSON.stringify({ model: draft }) });
      else {
        const saved = await api("/api/models", { method: "POST", body: JSON.stringify({ model: draft }) });
        setCurrentId(saved.id);
      }
      setMessage("Saved.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    }
  }

  async function run(kind: "simulate" | "stress" | "goal" | "voi" = "simulate") {
    if (!currentId) {
      setError("Save the model before running it from the workspace.");
      return;
    }
    setBusy(true);
    try {
      if (draft) await api(`/api/models/${currentId}`, { method: "PUT", body: JSON.stringify({ model: draft }) });
      const body = await api(`/api/models/${currentId}/run`, {
        method: "POST",
        body: JSON.stringify({ kind, trials: me?.plan.trials ?? 800, seed: 2026 }),
      });
      if (kind === "simulate") {
        setResult(body.result);
        setAnalysis("");
        setTab("results");
      } else if (kind === "goal") {
        const best = body.goal?.best;
        setAnalysis(best ? `${body.goal.note} Middle result ${best.mean.toFixed(0)}. Chance of the goal ${best.probGoal == null ? "—" : `${Math.round(best.probGoal * 100)}%`}.` : body.goal?.note || "No plan found.");
        setTab("results");
      } else if (kind === "voi") {
        setAnalysis(`Value of perfect information: ${body.voi.evpi.toFixed(0)}. ${body.voi.note}`);
        setTab("results");
      } else {
        setAnalysis((body.cases ?? []).map((c: { name: string; deltaMean: number }) => `${c.name}: ${c.deltaMean.toFixed(0)}`).join(" · "));
        setTab("results");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Run failed.");
    } finally {
      setBusy(false);
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "models", label: "Models" },
    { id: "edit", label: "Build" },
    { id: "results", label: "Results" },
    { id: "compare", label: "Compare" },
    { id: "data", label: "Track" },
    { id: "team", label: "Team" },
    { id: "plan", label: "Plan" },
    { id: "alerts", label: "Alerts" },
  ];

  if (!me) return <main className="wrap"><p>Opening your workspace…</p></main>;

  return (
    <main className="wrap">
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
        <nav className="nav">
          <Link href="/gallery">Marketplace</Link>
          <span className="muted">{me.user.name} · {me.plan.name}</span>
          <button className="textbtn" onClick={async () => { await fetch("/api/auth/sign-out", { method: "POST", credentials: "include" }); window.location.href = "/"; }}>Sign out</button>
        </nav>
      </header>
      {me.payments.card === "test" || me.payments.mpesa === "test" ? (
        <div className="banner">Test checkout is on. Confirming a test payment unlocks the plan here and does not charge a card or send an M-Pesa prompt.</div>
      ) : null}
      {me.payments.card === "unavailable" ? (
        <div className="banner">Paid checkout is closed on this site right now. Free models still run.</div>
      ) : null}
      {error ? <div className="banner bad">{error}</div> : null}
      {message ? <div className="banner ok">{message}</div> : null}

      <div className="layout">
        <aside className="side">
          {tabs.map((item) => (
            <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>{item.label}</button>
          ))}
        </aside>
        <section>
          {tab === "models" ? (
            <div className="panel">
              <h2>Your models</h2>
              <p className="muted">{me.usage.models} of {me.plan.models} saved on the {me.plan.name} plan.</p>
              <div className="row">
                {TEMPLATES.map((template) => (
                  <button key={template.templateId} className="btn secondary" onClick={() => createFrom(template.templateId!)}>{template.name}</button>
                ))}
                <button className="btn" onClick={() => { setDraft(blankModel(me.currency)); setCurrentId(null); setTab("edit"); }}>Blank model</button>
              </div>
              <table>
                <thead><tr><th>Name</th><th></th></tr></thead>
                <tbody>
                  {models.map((model) => (
                    <tr key={model.id}>
                      <td>{model.name}{model.sample ? " · sample" : ""}</td>
                      <td><button className="textbtn" onClick={() => { setCurrentId(model.id); setDraft(model.body); setTab("edit"); }}>Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {tab === "edit" && draft ? (
            <ModelBuilder draft={draft} setDraft={setDraft} onSave={saveDraft} onRun={() => run("simulate")} busy={busy} />
          ) : null}

          {tab === "results" ? (
            <div className="panel">
              <h2>Results</h2>
              {analysis ? <div className="banner ok">{analysis}</div> : null}
              {result ? (
                <>
                  <ResultsView result={result} currency={draft?.currency ?? me.currency} />
                  <div className="row">
                    <button className="btn secondary" onClick={() => downloadReport(draft?.name ?? "daycast", result, draft?.currency ?? me.currency)}>Download PDF</button>
                    <button className="btn secondary" onClick={() => run("stress")}>Stress test</button>
                    <button className="btn secondary" onClick={() => run("goal")}>Goal seek</button>
                    <button className="btn secondary" onClick={() => run("voi")}>Value of information</button>
                    <button className="btn" onClick={async () => {
                      if (!currentId) return;
                      try {
                        const shared = await api("/api/share", { method: "POST", body: JSON.stringify({ modelId: currentId }) });
                        const url = `${window.location.origin}${shared.path}`;
                        if (navigator.share) await navigator.share({ title: draft?.name ?? "Daycast", url });
                        setMessage(`Share link: ${shared.path}`);
                      } catch (err) { setError(err instanceof Error ? err.message : "Share failed"); }
                    }}>Share</button>
                    <button className="btn secondary" onClick={async () => {
                      if (!currentId || !draft) return;
                      try {
                        await api("/api/share", { method: "PUT", body: JSON.stringify({ modelId: currentId, title: draft.name, blurb: draft.summary }) });
                        setMessage("Listed in the marketplace.");
                      } catch (err) { setError(err instanceof Error ? err.message : "Could not list"); }
                    }}>List in marketplace</button>
                  </div>
                </>
              ) : <p className="muted">Run a saved model to see the odds and the recommendation.</p>}
            </div>
          ) : null}

          {tab === "compare" ? (
            <Compare draft={draft} base={result} other={compare} setOther={setCompare} currency={me.currency} trials={Math.min(me.plan.trials, 800)} />
          ) : null}
          {tab === "data" ? <DataPanel modelId={currentId} result={result} advanced={me.plan.advanced} onError={setError} onMessage={setMessage} /> : null}
          {tab === "team" ? <TeamPanel onError={setError} onMessage={setMessage} /> : null}
          {tab === "plan" ? <PlanPanel me={me} onDone={refresh} onError={setError} onMessage={setMessage} /> : null}
          {tab === "alerts" ? <AlertsPanel /> : null}
        </section>
      </div>

      <nav className="bottom">
        {tabs.slice(0, 5).map((item) => (
          <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </nav>
    </main>
  );
}

function Compare({ draft, base, other, setOther, currency, trials }: { draft: DaycastModel | null; base: SimulationResult | null; other: SimulationResult | null; setOther: (r: SimulationResult) => void; currency: string; trials: number }) {
  const [bump, setBump] = useState(10);
  return (
    <div className="panel">
      <h2>Compare scenarios</h2>
      <p className="muted">The second scenario raises the first uncertain input by a percentage you choose, then reruns with the same seed.</p>
      <div className="field"><label>Change the first input by %</label><input type="number" value={bump} onChange={(e) => setBump(Number(e.target.value))} /></div>
      <button className="btn" onClick={async () => {
        if (!draft) return;
        const { runSimulationAsync } = await import("@/lib/run-client");
        const next = structuredClone(draft);
        const input = next.inputs[0];
        const factor = 1 + bump / 100;
        if (input.dist.kind === "fixed") input.dist.value = (input.dist.value ?? 0) * factor;
        else if (input.dist.mode != null) input.dist.mode *= factor;
        else if (input.dist.mean != null) input.dist.mean *= factor;
        else if (input.dist.median != null) input.dist.median *= factor;
        setOther(await runSimulationAsync(next, { trials, seed: 2026 }));
      }}>Run comparison</button>
      {base && other ? (
        <table>
          <thead><tr><th></th><th>Base</th><th>Changed</th></tr></thead>
          <tbody>
            <tr><td>Middle {base.primary.label}</td><td>{base.primary.p50.toFixed(1)} {currency}</td><td>{other.primary.p50.toFixed(1)}</td></tr>
            <tr><td>Chance of goal</td><td>{base.primary.probGoal == null ? "—" : `${Math.round(base.primary.probGoal * 100)}%`}</td><td>{other.primary.probGoal == null ? "—" : `${Math.round(other.primary.probGoal * 100)}%`}</td></tr>
          </tbody>
        </table>
      ) : <p className="muted">Run the base model first, then compare.</p>}
    </div>
  );
}

function DataPanel({ modelId, result, advanced, onError, onMessage }: { modelId: string | null; result: SimulationResult | null; advanced: boolean; onError: (s: string) => void; onMessage: (s: string) => void }) {
  const [column, setColumn] = useState("sales");
  const [report, setReport] = useState("");
  const [rows, setRows] = useState<Prediction[]>([]);
  const [actuals, setActuals] = useState<Record<string, string>>({});

  async function load() {
    if (!modelId) return;
    const response = await fetch(`/api/analyze?modelId=${encodeURIComponent(modelId)}`, { credentials: "include" });
    const body = await response.json();
    if (response.ok) setRows(body.predictions ?? []);
  }
  useEffect(() => { load().catch(() => undefined); }, [modelId]);

  const scored = rows.filter((row) => row.actual != null);
  const mae = scored.length ? scored.reduce((s, row) => s + Math.abs((row.actual ?? 0) - row.predicted), 0) / scored.length : null;

  return (
    <div className="panel">
      <h2>Track predictions</h2>
      <p className="muted">Save the middle result from a run, then enter what actually happened. Daycast keeps the miss, it does not rewrite the earlier prediction.</p>
      {!advanced ? <div className="banner">CSV fitting, backtesting, and prediction tracking are on Studio and Team.</div> : null}
      <button className="btn" disabled={!modelId || !result} onClick={async () => {
        if (!modelId || !result) return;
        const response = await fetch("/api/analyze", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ modelId, label: result.primary.label, predicted: result.primary.p50 }) });
        const body = await response.json();
        if (!response.ok) onError(body.error || "Could not store prediction");
        else { onMessage("Prediction saved from this run."); await load(); }
      }}>Save this run’s middle result</button>
      {mae != null ? <p>Average miss so far: {mae.toFixed(1)} across {scored.length} checked predictions.</p> : null}
      <table>
        <thead><tr><th>Prediction</th><th>Predicted</th><th>Actual</th><th></th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.label}</td>
              <td>{row.predicted.toFixed(1)}</td>
              <td>{row.actual == null ? <input value={actuals[row.id] ?? ""} onChange={(e) => setActuals({ ...actuals, [row.id]: e.target.value })} /> : row.actual.toFixed(1)}</td>
              <td>{row.actual == null ? <button className="textbtn" onClick={async () => {
                const actual = Number(actuals[row.id]);
                if (!Number.isFinite(actual)) return;
                const response = await fetch("/api/analyze", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ predictionId: row.id, actual }) });
                if (!response.ok) onError("Could not save the actual.");
                else await load();
              }}>Save actual</button> : `${(row.actual - row.predicted).toFixed(1)} miss`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Fit from your history</h3>
      <div className="field"><label>Column name</label><input value={column} onChange={(e) => setColumn(e.target.value)} /></div>
      <input type="file" accept=".csv,text/csv" onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const csv = await file.text();
        const response = await fetch("/api/analyze", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ csv, column, modelId }) });
        const body = await response.json();
        if (!response.ok) { onError(body.error || "Could not fit"); return; }
        setReport(`Fitted ${body.rows} rows. Recommended ${body.fit.recommended}. ${body.history ? `Backtest error ${body.history.modelMae.toFixed(2)} vs naive ${body.history.naiveMae.toFixed(2)}.` : "Add more rows to backtest."}`);
      }} />
      {report ? <p>{report}</p> : null}
    </div>
  );
}

function TeamPanel({ onError, onMessage }: { onError: (s: string) => void; onMessage: (s: string) => void }) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [members, setMembers] = useState<{ name: string; email: string; role: string }[]>([]);
  useEffect(() => {
    fetch("/api/workspace", { credentials: "include" }).then((r) => r.json()).then((body) => setMembers(body.members ?? []));
  }, []);
  return (
    <div className="panel">
      <h2>Workspace</h2>
      <ul>{members.map((m) => <li key={m.email}>{m.name} · {m.email} · {m.role}</li>)}</ul>
      <div className="field"><label>Invite email</label><input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <button className="btn" onClick={async () => {
        const response = await fetch("/api/workspace", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "invite", email }) });
        const body = await response.json();
        if (!response.ok) onError(body.error || "Invite failed");
        else onMessage(`${body.note} Code: ${body.token}`);
      }}>Create invite</button>
      <div className="field"><label>Join with a code</label><input value={token} onChange={(e) => setToken(e.target.value)} /></div>
      <button className="btn secondary" onClick={async () => {
        const response = await fetch("/api/workspace", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "join", token }) });
        const body = await response.json();
        if (!response.ok) onError(body.error || "Could not join");
        else onMessage("Joined the workspace.");
      }}>Join</button>
    </div>
  );
}

function PlanPanel({ me, onDone, onError, onMessage }: { me: Me; onDone: () => void; onError: (s: string) => void; onMessage: (s: string) => void }) {
  const [prices, setPrices] = useState<{ studio: number; team: number; currency: string; note: string } | null>(null);
  const [reference, setReference] = useState("");
  useEffect(() => {
    fetch("/api/billing", { credentials: "include" }).then((r) => r.json()).then((body) => setPrices({ ...body.prices, note: body.note }));
  }, [me.currency]);
  async function checkout(plan: "studio" | "team", method: "card" | "mpesa") {
    const response = await fetch("/api/billing", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "start", plan, method }) });
    const body = await response.json();
    if (!response.ok) { onError(body.error || "Checkout failed"); return; }
    if (body.checkoutUrl) {
      window.location.href = body.checkoutUrl;
      return;
    }
    setReference(body.reference);
    onMessage(body.message);
  }
  return (
    <div className="panel">
      <h2>Plan and currency</h2>
      <p>Current plan: {me.plan.name}. Display currency: {me.currency}.</p>
      <div className="field">
        <label>Currency</label>
        <select value={me.currency} onChange={async (e) => {
          await fetch("/api/me", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ currency: e.target.value }) });
          onDone();
        }}>
          {["KES", "USD", "NGN", "EUR", "GBP", "UGX", "TZS", "ZAR", "INR"].map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {prices ? <p className="muted">Studio {prices.currency} {prices.studio} / month. Team {prices.currency} {prices.team} / month. {prices.note}</p> : null}
      <div className="row">
        <button className="btn" onClick={() => checkout("studio", "card")}>Studio by card</button>
        <button className="btn secondary" onClick={() => checkout("studio", "mpesa")}>Studio by M-Pesa</button>
        <button className="btn" onClick={() => checkout("team", "card")}>Team by card</button>
        <button className="btn secondary" onClick={() => checkout("team", "mpesa")}>Team by M-Pesa</button>
      </div>
      {reference && me.payments.card === "test" && me.plan.id === "free" ? <button className="btn accent" onClick={async () => {
        const response = await fetch("/api/billing", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "confirm", reference }) });
        const body = await response.json();
        if (!response.ok) onError(body.error || "Could not confirm");
        else { setReference(""); onMessage(body.message); onDone(); }
      }}>Confirm test payment</button> : null}
      <button className="btn secondary" style={{ marginTop: 12 }} onClick={async () => {
        const response = await fetch("/api/billing", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "cancel" }) });
        const body = await response.json();
        if (!response.ok) onError(body.error || "Could not cancel");
        else onMessage(body.message);
      }}>Cancel renewal</button>
    </div>
  );
}

function AlertsPanel() {
  const [alerts, setAlerts] = useState<{ id: string; message: string }[]>([]);
  useEffect(() => {
    fetch("/api/alerts", { credentials: "include" }).then((r) => r.json()).then((body) => setAlerts(body.alerts ?? []));
  }, []);
  return (
    <div className="panel">
      <h2>Alerts</h2>
      {alerts.length === 0 ? <p className="muted">No outlook changes yet. An alert appears when a rerun moves the goal chance by 10 points or more.</p> : null}
      <ul>{alerts.map((alert) => <li key={alert.id}>{alert.message}</li>)}</ul>
      <button className="btn secondary" onClick={() => fetch("/api/alerts", { method: "POST", credentials: "include" })}>Mark read</button>
    </div>
  );
}

function blankModel(currency: string): DaycastModel {
  return {
    version: 1,
    name: "Untitled model",
    summary: "Custom model",
    currency,
    horizonLabel: "One period",
    inputs: [
      { id: "sales", label: "Sales", currency, dist: { kind: "triangular", min: 80, mode: 100, max: 140 } },
      { id: "cost", label: "Cost", currency, dist: { kind: "fixed", value: 70 } },
    ],
    correlations: [],
    calculations: [{ id: "profit", label: "Profit", formula: "sales - cost" }],
    outputs: [{ id: "profit", label: "Profit", higherIsBetter: true, currency: true, goal: 0, goalLabel: "a profit" }],
    primaryOutput: "profit",
    sample: false,
  };
}
