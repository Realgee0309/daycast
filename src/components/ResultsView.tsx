"use client";

import { useEffect, useState } from "react";
import type { SimulationResult } from "@/engine/simulate";
import { fmt, pct } from "@/engine/simulate";

export function ResultsView({ result, currency }: { result: SimulationResult; currency: string }) {
  const [step, setStep] = useState(0);
  const playing = result.playback.length > 0;
  useEffect(() => {
    setStep(0);
  }, [result]);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setStep((s) => (s + 1) % result.playback.length);
    }, 700);
    return () => window.clearInterval(id);
  }, [playing, result]);

  const max = Math.max(...result.primary.histogram.counts, 1);
  const event = result.playback[step];

  return (
    <div>
      <p className="odds">{result.recommendation.headline}</p>
      <p>{result.recommendation.detail}</p>
      <div className="banner ok">{result.recommendation.action}</div>
      <div className="stats">
        <div className="stat"><b>{money(result.primary.p10, currency, result.primary.label)}</b><span>Cautious</span></div>
        <div className="stat"><b>{money(result.primary.p50, currency, result.primary.label)}</b><span>Middle</span></div>
        <div className="stat"><b>{money(result.primary.p90, currency, result.primary.label)}</b><span>Strong</span></div>
        <div className="stat"><b>{result.primary.probGoal == null ? "—" : pct(result.primary.probGoal)}</b><span>Chance of the goal</span></div>
      </div>
      <div className="bars" aria-label="Outcome histogram">
        {result.primary.histogram.counts.map((count, i) => (
          <i key={i} style={{ height: `${(count / max) * 100}%` }} title={`${count} runs`} />
        ))}
      </div>
      <p className="muted">Each bar is a slice of {result.trials} simulated runs. Seed {result.seed}. Same seed, same result.</p>
      <h3>What moves the result</h3>
      <div className="tornado">
        {result.sensitivity.slice(0, 6).map((row) => (
          <div key={row.inputId}>
            <span>{row.label}</span>
            <div className="track"><span style={{ width: `${Math.min(100, Math.abs(row.correlation) * 100)}%` }} /></div>
            <span>{row.correlation.toFixed(2)}</span>
          </div>
        ))}
      </div>
      {playing && event ? (
        <div style={{ marginTop: 16 }}>
          <h3>One simulated run</h3>
          <div className="play">
            {event.note}
            {event.queue || event.busy ? ` · queue ${event.queue} · busy ${event.busy}` : ""}
            {event.stock != null ? ` · stock ${event.stock}` : ""}
          </div>
        </div>
      ) : null}
      <ul>
        {result.plain.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </div>
  );
}

function money(value: number, currency: string, label: string): string {
  const text = fmt(value);
  if (/profit|revenue|cash|surplus|cost/i.test(label)) return `${currency} ${text}`;
  return text;
}

export function downloadReport(title: string, result: SimulationResult) {
  const lines = [
    title,
    `Seed ${result.seed}, trials ${result.trials}`,
    ...result.plain,
    "",
    "Sensitivity",
    ...result.sensitivity.map((row) => `${row.label}: ${row.correlation.toFixed(3)}`),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/\s+/g, "-").toLowerCase()}-daycast.txt`;
  a.click();
  URL.revokeObjectURL(url);
}
