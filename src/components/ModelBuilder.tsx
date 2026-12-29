"use client";

import type { DaycastModel, ModelInput } from "@/engine/model";
import { distMean } from "@/engine/distributions";
import { CURRENCIES } from "@/engine/model";

export function ModelBuilder({
  draft,
  setDraft,
  onSave,
  onRun,
  busy,
}: {
  draft: DaycastModel;
  setDraft: (model: DaycastModel) => void;
  onSave: () => void;
  onRun: () => void;
  busy?: boolean;
}) {
  const names = [
    ...draft.inputs.map((i) => i.id),
    ...draft.calculations.map((c) => c.id),
    ...(draft.operations ? ["ops_served", "ops_lost", "ops_wait", "ops_balked", "ops_stockouts"] : []),
  ];

  function patch(mut: (model: DaycastModel) => void) {
    const next = structuredClone(draft);
    mut(next);
    next.sample = false;
    setDraft(next);
  }

  return (
    <div className="panel">
      <h2>{draft.name}</h2>
      {draft.sample ? <div className="banner">This model still uses sample template numbers.</div> : null}
      <div className="fields">
        <div className="field"><label>Name</label><input value={draft.name} onChange={(e) => patch((m) => { m.name = e.target.value; })} /></div>
        <div className="field">
          <label>Currency</label>
          <select value={draft.currency} onChange={(e) => patch((m) => { m.currency = e.target.value; })}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label>What this model is for</label><input value={draft.summary} onChange={(e) => patch((m) => { m.summary = e.target.value; })} /></div>

      <h3>Inputs</h3>
      <p className="muted">Enter a low, usual, and high figure. Daycast treats that range as uncertain. A fixed input stays the same in every run.</p>
      {draft.inputs.map((input, index) => (
        <div className="builder-card" key={input.id}>
          <div className="fields">
            <div className="field"><label>Name people will see</label><input value={input.label} onChange={(e) => patch((m) => { m.inputs[index].label = e.target.value; })} /></div>
            <div className="field">
              <label>Shape</label>
              <select value={input.dist.kind === "fixed" ? "fixed" : "triangular"} onChange={(e) => patch((m) => {
                const current = center(input);
                m.inputs[index].dist = e.target.value === "fixed"
                  ? { kind: "fixed", value: current }
                  : { kind: "triangular", min: current * 0.8, mode: current, max: current * 1.2 };
              })}>
                <option value="triangular">Low, usual, high</option>
                <option value="fixed">Fixed number</option>
              </select>
            </div>
          </div>
          {input.dist.kind === "fixed" ? (
            <div className="field"><label>Value</label><input type="number" value={input.dist.value ?? 0} onChange={(e) => patch((m) => { m.inputs[index].dist.value = Number(e.target.value); })} /></div>
          ) : (
            <div className="fields">
              <div className="field"><label>Low</label><input type="number" value={input.dist.min ?? 0} onChange={(e) => patch((m) => { m.inputs[index].dist.min = Number(e.target.value); })} /></div>
              <div className="field"><label>Usual</label><input type="number" value={input.dist.mode ?? center(input)} onChange={(e) => patch((m) => { m.inputs[index].dist.mode = Number(e.target.value); })} /></div>
              <div className="field"><label>High</label><input type="number" value={input.dist.max ?? 0} onChange={(e) => patch((m) => { m.inputs[index].dist.max = Number(e.target.value); })} /></div>
            </div>
          )}
          <label className="muted">
            <input type="checkbox" checked={Boolean(input.decision)} onChange={(e) => patch((m) => {
              m.inputs[index].decision = e.target.checked;
              if (e.target.checked) {
                const mid = center(input);
                m.inputs[index].decisionMin = input.decisionMin ?? mid * 0.8;
                m.inputs[index].decisionMax = input.decisionMax ?? mid * 1.2;
                m.inputs[index].decisionStep = input.decisionStep ?? Math.max(1, mid * 0.1);
              }
            })} /> This is a decision I can change
          </label>
          {input.decision ? (
            <div className="fields">
              <div className="field"><label>Lowest I would try</label><input type="number" value={input.decisionMin ?? 0} onChange={(e) => patch((m) => { m.inputs[index].decisionMin = Number(e.target.value); })} /></div>
              <div className="field"><label>Highest I would try</label><input type="number" value={input.decisionMax ?? 0} onChange={(e) => patch((m) => { m.inputs[index].decisionMax = Number(e.target.value); })} /></div>
            </div>
          ) : null}
          <button className="textbtn" type="button" onClick={() => patch((m) => { m.inputs.splice(index, 1); })}>Remove input</button>
        </div>
      ))}
      <button className="btn secondary" type="button" onClick={() => patch((m) => {
        const id = `input_${m.inputs.length + 1}`;
        m.inputs.push({ id, label: "New input", dist: { kind: "triangular", min: 8, mode: 10, max: 14 } });
      })}>Add input</button>

      <h3>Calculations</h3>
      <p className="muted">Tap a name to add it to the last formula. Formulas are checked, never run as code.</p>
      <div className="row" style={{ marginBottom: 8 }}>
        {names.map((name) => (
          <button key={name} className="btn secondary" type="button" onClick={() => patch((m) => {
            const last = m.calculations[m.calculations.length - 1];
            if (!last) return;
            last.formula = `${last.formula} ${name}`.trim();
          })}>{name}</button>
        ))}
      </div>
      {draft.calculations.map((step, index) => (
        <div className="builder-card" key={step.id}>
          <div className="field"><label>Result name</label><input value={step.label} onChange={(e) => patch((m) => { m.calculations[index].label = e.target.value; })} /></div>
          <div className="field"><label>Formula</label><input value={step.formula} onChange={(e) => patch((m) => { m.calculations[index].formula = e.target.value; })} /></div>
        </div>
      ))}
      <button className="btn secondary" type="button" onClick={() => patch((m) => {
        const id = `calc_${m.calculations.length + 1}`;
        m.calculations.push({ id, label: "New result", formula: m.inputs[0]?.id ?? "1" });
        if (!m.outputs.some((o) => o.id === id)) {
          m.outputs.push({ id, label: "New result", higherIsBetter: true, goal: 0, goalLabel: "the goal" });
        }
      })}>Add calculation</button>

      <h3>Queue and stock</h3>
      <label className="muted">
        <input type="checkbox" checked={Boolean(draft.operations)} onChange={(e) => patch((m) => {
          if (!e.target.checked) {
            delete m.operations;
            return;
          }
          const first = m.inputs[0]?.id ?? "1";
          m.operations = {
            arrivalRate: m.inputs.find((i) => i.id === "arrivals")?.id ?? first,
            serviceMinutes: m.inputs.find((i) => i.id === "service")?.id ?? first,
            servers: m.inputs.find((i) => i.id === "tables" || i.id === "clinicians")?.id ?? first,
            openHour: 8,
            closeHour: 18,
            balkAt: m.inputs.find((i) => i.id === "patience")?.id ?? "6",
            stockStart: m.inputs.find((i) => i.id === "stock")?.id ?? "80",
            reorderPoint: "20",
            reorderQty: "40",
            leadHours: "12",
            unitsPerSale: "1",
            days: 1,
          };
        })} /> Include a queue, opening hours, and stock
      </label>
      {draft.operations ? (
        <div className="fields">
          <div className="field"><label>Opens at hour</label><input type="number" value={draft.operations.openHour} onChange={(e) => patch((m) => { if (m.operations) m.operations.openHour = Number(e.target.value); })} /></div>
          <div className="field"><label>Closes at hour</label><input type="number" value={draft.operations.closeHour} onChange={(e) => patch((m) => { if (m.operations) m.operations.closeHour = Number(e.target.value); })} /></div>
        </div>
      ) : null}

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn" type="button" onClick={onSave}>Save</button>
        <button className="btn accent" type="button" disabled={busy} onClick={onRun}>{busy ? "Running…" : "Run"}</button>
      </div>
    </div>
  );
}

function center(input: ModelInput): number {
  if (input.dist.kind === "fixed") return input.dist.value ?? 0;
  if (input.dist.mode != null) return input.dist.mode;
  if (input.dist.median != null) return input.dist.median;
  if (input.dist.mean != null) return input.dist.mean;
  return distMean(input.dist);
}
