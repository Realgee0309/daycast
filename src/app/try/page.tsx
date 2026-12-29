"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { TEMPLATES, templateById } from "@/engine/templates";
import type { SimulationResult } from "@/engine/simulate";
import type { DaycastModel } from "@/engine/model";
import { distMean } from "@/engine/distributions";
import { ResultsView, downloadReport } from "@/components/ResultsView";
import { runSimulationAsync } from "@/lib/run-client";

export default function TryPage() {
  const [templateId, setTemplateId] = useState("shop");
  const [model, setModel] = useState<DaycastModel>(() => structuredClone(TEMPLATES[0]));
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const editable = useMemo(() => model.inputs.filter((input) => input.dist.kind !== "fixed" || input.decision), [model]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("template") || "shop";
    const next = templateById(id);
    if (!next) return;
    setTemplateId(id);
    setModel(next);
  }, []);

  function choose(id: string) {
    const next = templateById(id);
    if (!next) return;
    setTemplateId(id);
    setModel(next);
    setResult(null);
  }

  function setNumber(id: string, value: number) {
    setModel((current) => {
      const next = structuredClone(current);
      const input = next.inputs.find((item) => item.id === id);
      if (!input) return current;
      if (input.dist.kind === "fixed") input.dist.value = value;
      else if (input.dist.mode != null) input.dist.mode = value;
      else if (input.dist.median != null) input.dist.median = value;
      else if (input.dist.mean != null) input.dist.mean = value;
      else if (input.dist.lambda != null) input.dist.lambda = value;
      input.dist = { ...input.dist };
      next.sample = true;
      return next;
    });
  }

  async function run() {
    setError("");
    setBusy(true);
    try {
      const started = await runSimulationAsync(model, { trials: model.operations ? 240 : 1200, seed: 2026, playback: true });
      setResult(started);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run this model.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="wrap">
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
        <nav className="nav">
          <Link href="/gallery">Marketplace</Link>
          <Link href="/signup">Save with an account</Link>
        </nav>
      </header>
      <div className="banner">Sample data. These figures are a starting template, not a real business. Change them before you decide anything.</div>
      <div className="panel">
        <h2>Try a model</h2>
        <p className="muted">This page runs on your phone or computer. An account is only needed to save, share, and keep history.</p>
        <div className="field">
          <label>Template</label>
          <select value={templateId} onChange={(e) => choose(e.target.value)}>
            {TEMPLATES.map((template) => <option key={template.templateId} value={template.templateId}>{template.name}</option>)}
          </select>
        </div>
        <div className="fields">
          {editable.map((input) => (
            <div className="field" key={input.id}>
              <label>{input.label}{input.currency ? ` (${input.currency})` : ""}</label>
              <input type="number" value={center(input)} onChange={(e) => setNumber(input.id, Number(e.target.value))} />
            </div>
          ))}
        </div>
        <button className="btn accent" disabled={busy} onClick={run}>{busy ? "Running…" : "Run the simulations"}</button>
        {error ? <div className="banner bad">{error}</div> : null}
      </div>
      {result ? (
        <div className="panel">
          <ResultsView result={result} currency={model.currency} />
          <button className="btn secondary" onClick={() => downloadReport(model.name, result, model.currency)}>Download PDF report</button>
        </div>
      ) : null}
    </main>
  );
}

function center(input: DaycastModel["inputs"][number]): number {
  const dist = input.dist;
  if (dist.kind === "fixed") return dist.value ?? 0;
  if (dist.mode != null) return dist.mode;
  if (dist.median != null) return dist.median;
  if (dist.mean != null) return dist.mean;
  if (dist.lambda != null) return dist.lambda;
  return Number(distMean(dist).toFixed(4));
}
