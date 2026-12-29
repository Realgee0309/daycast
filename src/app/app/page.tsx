"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { TEMPLATES, templateById, SAMPLE_FX_NOTE } from "@/engine/templates";
import type { DaycastModel, ModelInput } from "@/engine/model";
import { validateModel } from "@/engine/model";
import { distMean } from "@/engine/distributions";
import type { SimulationResult } from "@/engine/simulate";
import { ResultsView, downloadReport } from "@/components/ResultsView";

type Tab = "models" | "edit" | "results" | "compare" | "data" | "team" | "plan" | "alerts";

interface Me {
  user: { name: string; email: string };
  currency: string;
  plan: { id: string; name: string; models: number; trials: number; advanced: boolean; seats: number };
  usage: { models: number };
  payments: { card: string; mpesa: string };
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

  async function refresh() {
    const meRes = await fetch("/api/me", { credentials: "include" });
    if (meRes.status === 401) {
      window.location.href = "/login";
      return;
    }
    const meBody = await meRes.json();
    setMe(meBody);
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
    try {
      if (draft) await api(`/api/models/${currentId}`, { method: "PUT", body: JSON.stringify({ model: draft }) });
      const body = await api(`/api/models/${currentId}/run`, {
        method: "POST",
        body: JSON.stringify({ kind, trials: me?.plan.trials ?? 400, seed: 2026 }),
      });
      if (kind === "simulate") {
        setResult(body.result);
        setTab("results");
      } else {
        setMessage(JSON.stringify(body.goal ?? body.voi ?? body.cases?.map((c: { name: string; deltaMean: number }) => `${c.name}: ${c.deltaMean.toFixed(0)}`)));
        setTab("results");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Run failed.");
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "models", label: "Models" },
    { id: "edit", label: "Edit" },
    { id: "results", label: "Results" },
    { id: "compare", label: "Compare" },
    { id: "data", label: "Data" },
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
          <span className="muted">{me.user.name} · {me.plan.name}</span>
          <button className="textbtn" onClick={async () => { await fetch("/api/auth/sign-out", { method: "POST", credentials: "include" }); window.location.href = "/"; }}>Sign out</button>
        </nav>
      </header>
      {me.payments.card === "test" || me.payments.mpesa === "test" ? (
        <div className="banner">Payments are in TEST MODE. No card or M-Pesa charge is real until provider keys are configured.</div>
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
            <Editor draft={draft} setDraft={setDraft} onSave={saveDraft} onRun={() => run("simulate")} currency={me.currency} />
          ) : null}

          {tab === "results" ? (
            <div className="panel">
              <h2>Results</h2>
              {result ? (
                <>
                  <ResultsView result={result} currency={draft?.currency ?? me.currency} />
                  <div className="row">
                    <button className="btn secondary" onClick={() => downloadReport(draft?.name ?? "daycast", result)}>Download report</button>
                    <button className="btn secondary" onClick={() => run("stress")}>Stress test</button>
                    <button className="btn secondary" onClick={() => run("goal")}>Goal seek</button>
                    <button className="btn secondary" onClick={() => run("voi")}>Value of information</button>
                    <button className="btn" onClick={async () => {
                      if (!currentId) return;
                      try {
                        const shared = await api("/api/share", { method: "POST", body: JSON.stringify({ modelId: currentId }) });
                        setMessage(`Share link: ${shared.path}`);
                      } catch (err) { setError(err instanceof Error ? err.message : "Share failed"); }
                    }}>Share</button>
                    <button className="btn secondary" onClick={async () => {
                      if (!currentId || !draft) return;
                      try {
                        await api("/api/share", { method: "PUT", body: JSON.stringify({ modelId: currentId, title: draft.name, blurb: draft.summary }) });
                        setMessage("Listed in the gallery.");
                      } catch (err) { setError(err instanceof Error ? err.message : "Could not list"); }
                    }}>List in gallery</button>
                  </div>
                </>
              ) : <p className="muted">Run a saved model to see the odds and the recommendation.</p>}
            </div>
          ) : null}

          {tab === "compare" ? (
            <Compare draft={draft} base={result} other={compare} setOther={setCompare} currency={me.currency} />
          ) : null}

          {tab === "data" ? <DataPanel modelId={currentId} advanced={me.plan.advanced} onError={setError} onMessage={setMessage} /> : null}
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

function Editor({ draft, setDraft, onSave, onRun, currency }: { draft: DaycastModel; setDraft: (m: DaycastModel) => void; onSave: () => void; onRun: () => void; currency: string }) {
  function updateInput(id: string, value: number) {
    const next = structuredClone(draft);
    const input = next.inputs.find((item) => item.id === id);
    if (!input) return;
    if (input.dist.kind === "fixed") input.dist.value = value;
    else if (input.dist.mode != null) input.dist.mode = value;
    else if (input.dist.median != null) input.dist.median = value;
    else if (input.dist.mean != null) input.dist.mean = value;
    next.sample = false;
    setDraft(next);
  }
  return (
    <div className="panel">
      <h2>{draft.name}</h2>
      {draft.sample ? <div className="banner">This model still uses sample template numbers.</div> : null}
      <div className="field"><label>Name</label><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value, sample: false })} /></div>
      <div className="field">
        <label>Currency</label>
        <select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })}>
          {["KES", "USD", "NGN", "EUR", "GBP", "UGX", "TZS", "ZAR"].map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="fields">
        {draft.inputs.map((input) => (
          <div className="field" key={input.id}>
            <label>{input.label}{input.currency ? ` (${input.currency})` : ""} · usual {distMean(input.dist).toFixed(2)}</label>
            <input type="number" value={center(input)} onChange={(e) => updateInput(input.id, Number(e.target.value))} />
          </div>
        ))}
      </div>
      <h3>Calculations</h3>
      {draft.calculations.map((step, index) => (
        <div className="field" key={step.id}>
          <label>{step.label}</label>
          <input value={step.formula} onChange={(e) => {
            const next = structuredClone(draft);
            next.calculations[index].formula = e.target.value;
            setDraft(next);
          }} />
        </div>
      ))}
      <div className="row">
        <button className="btn secondary" onClick={() => {
          const next = structuredClone(draft);
          const id = `input_${next.inputs.length + 1}`;
          next.inputs.push({ id, label: "New input", dist: { kind: "triangular", min: 1, mode: 2, max: 3 } });
          setDraft(next);
        }}>Add input</button>
        <button className="btn secondary" onClick={() => {
          const next = structuredClone(draft);
          next.calculations.push({ id: `calc_${next.calculations.length + 1}`, label: "New calculation", formula: next.inputs[0]?.id ?? "1" });
          setDraft(next);
        }}>Add calculation</button>
        <label className="muted"><input type="checkbox" checked={Boolean(draft.simulateFx)} onChange={(e) => setDraft({ ...draft, simulateFx: e.target.checked })} /> Simulate FX movement</label>
      </div>
      <p className="muted">Formulas may use + − × ÷, comparisons, and min, max, if. They are parsed, never executed as code. Mixed currencies need an fx rate saved on the plan page. {currency}</p>
      <FxBox draft={draft} setDraft={setDraft} />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" onClick={onSave}>Save</button>
        <button className="btn copper" onClick={onRun}>Run</button>
      </div>
    </div>
  );
}

function FxBox({ draft, setDraft }: { draft: DaycastModel; setDraft: (m: DaycastModel) => void }) {
  const foreign = useMemo(() => [...new Set(draft.inputs.map((i) => i.currency).filter((c) => c && c !== draft.currency))] as string[], [draft]);
  if (foreign.length === 0) return null;
  return (
    <div className="note">
      <strong>Mixed currencies</strong>
      <p className="muted">{SAMPLE_FX_NOTE}</p>
      {foreign.map((code) => {
        const existing = draft.fx?.find((f) => f.from === code && f.to === draft.currency);
        return (
          <div className="field" key={code}>
            <label>1 {code} in {draft.currency}</label>
            <input type="number" value={existing?.rate ?? ""} onChange={(e) => {
              const rate = Number(e.target.value);
              const rest = (draft.fx ?? []).filter((f) => !(f.from === code && f.to === draft.currency));
              setDraft({ ...draft, fx: [...rest, { from: code, to: draft.currency, rate, vol: 0.08 }] });
            }} />
          </div>
        );
      })}
    </div>
  );
}

function Compare({ draft, base, other, setOther, currency }: { draft: DaycastModel | null; base: SimulationResult | null; other: SimulationResult | null; setOther: (r: SimulationResult) => void; currency: string }) {
  const [bump, setBump] = useState(10);
  return (
    <div className="panel">
      <h2>Compare scenarios</h2>
      <p className="muted">The second scenario raises the first uncertain input by a percentage you choose, then reruns with the same seed.</p>
      <div className="field"><label>Change the first input by %</label><input type="number" value={bump} onChange={(e) => setBump(Number(e.target.value))} /></div>
      <button className="btn" onClick={async () => {
        if (!draft) return;
        const { runSimulation } = await import("@/engine/simulate");
        const next = structuredClone(draft);
        const input = next.inputs[0];
        const factor = 1 + bump / 100;
        if (input.dist.kind === "fixed") input.dist.value = (input.dist.value ?? 0) * factor;
        else if (input.dist.mode != null) input.dist.mode *= factor;
        else if (input.dist.mean != null) input.dist.mean *= factor;
        else if (input.dist.median != null) input.dist.median *= factor;
        setOther(runSimulation(next, { trials: 300, seed: 2026 }));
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

function DataPanel({ modelId, advanced, onError, onMessage }: { modelId: string | null; advanced: boolean; onError: (s: string) => void; onMessage: (s: string) => void }) {
  const [column, setColumn] = useState("sales");
  const [report, setReport] = useState<string>("");
  return (
    <div className="panel">
      <h2>Fit from your history</h2>
      {!advanced ? <div className="banner">CSV fitting and backtesting are on Studio and Team.</div> : null}
      <div className="field"><label>Column name</label><input value={column} onChange={(e) => setColumn(e.target.value)} /></div>
      <input type="file" accept=".csv,text/csv" onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const csv = await file.text();
        const response = await fetch("/api/analyze", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ csv, column, modelId }) });
        const body = await response.json();
        if (!response.ok) { onError(body.error || "Could not fit"); return; }
        setReport(`Fitted ${body.rows} rows. Recommended ${body.fit.recommended}. Normal mean ${body.fit.normal.mean.toFixed(2)}. ${body.history ? `Backtest error ${body.history.modelMae.toFixed(2)} vs naive ${body.history.naiveMae.toFixed(2)}.` : "Add more rows to backtest."}`);
      }} />
      {report ? <p>{report}</p> : null}
      <button className="btn secondary" onClick={async () => {
        if (!modelId) return;
        const response = await fetch("/api/analyze", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ modelId, label: "Next period", predicted: 0 }) });
        const body = await response.json();
        if (!response.ok) onError(body.error || "Could not store prediction");
        else onMessage("Prediction stored. Add the actual later from this model’s history.");
      }}>Store a prediction placeholder</button>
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
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  useEffect(() => {
    fetch("/api/billing", { credentials: "include" }).then((r) => r.json()).then((body) => setPrices({ ...body.prices, note: body.note }));
  }, []);
  async function checkout(plan: "studio" | "team", method: "card" | "mpesa") {
    const response = await fetch("/api/billing", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "start", plan, method, phone }) });
    const body = await response.json();
    if (!response.ok) { onError(body.error || "Checkout failed"); return; }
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
          {["KES", "USD", "NGN", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {prices ? <p className="muted">Studio {prices.currency} {prices.studio} / month. Team {prices.currency} {prices.team} / month. {prices.note}</p> : null}
      <div className="field"><label>M-Pesa phone, for a live prompt only</label><input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
      <div className="row">
        <button className="btn" onClick={() => checkout("studio", "card")}>Studio by card</button>
        <button className="btn secondary" onClick={() => checkout("studio", "mpesa")}>Studio by M-Pesa</button>
        <button className="btn" onClick={() => checkout("team", "card")}>Team by card</button>
      </div>
      {reference ? <button className="btn copper" onClick={async () => {
        const response = await fetch("/api/billing", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "confirm", reference }) });
        const body = await response.json();
        if (!response.ok) onError(body.error || "Could not confirm");
        else { onMessage(body.message); onDone(); }
      }}>Confirm test payment</button> : null}
      <FxFetch onMessage={onMessage} onError={onError} />
    </div>
  );
}

function FxFetch({ onMessage, onError }: { onMessage: (s: string) => void; onError: (s: string) => void }) {
  return (
    <div style={{ marginTop: 16 }}>
      <h3>Exchange rates</h3>
      <p className="muted">{SAMPLE_FX_NOTE}</p>
      <button className="btn secondary" onClick={async () => {
        const response = await fetch("/api/fx", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "fetch", base: "USD" }) });
        const body = await response.json();
        if (!response.ok) { onError(body.error || "No rate"); return; }
        onMessage(`${body.note} Source: ${body.source}. As of: ${body.asOf ?? "unknown"}. USD/KES ${body.rates?.KES ?? "n/a"}.`);
      }}>Fetch published USD rates</button>
    </div>
  );
}

function AlertsPanel() {
  const [alerts, setAlerts] = useState<{ id: string; message: string; created_at: string }[]>([]);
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

function center(input: ModelInput): number {
  if (input.dist.kind === "fixed") return input.dist.value ?? 0;
  if (input.dist.mode != null) return input.dist.mode;
  if (input.dist.median != null) return input.dist.median;
  if (input.dist.mean != null) return input.dist.mean;
  return distMean(input.dist);
}
