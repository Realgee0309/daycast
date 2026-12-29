"use client";

import { useEffect, useMemo, useState } from "react";
import type { SimulationResult } from "@/engine/simulate";
import { fmt, pct } from "@/engine/simulate";
import { buildPdfReport } from "@/lib/pdf-report";

export function ResultsView({ result, currency }: { result: SimulationResult; currency: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const day = result.day ?? [];

  useEffect(() => {
    setStep(0);
    setPlaying(true);
  }, [result]);

  useEffect(() => {
    if (!playing || day.length < 2) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % day.length), 280);
    return () => window.clearInterval(id);
  }, [playing, day.length, result]);

  const max = Math.max(...result.primary.histogram.counts, 1);
  const frame = day[step];
  const path = useMemo(() => dayPath(day.map((f) => f.cash)), [day]);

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
          <i
            key={i}
            className={hover === i ? "on" : ""}
            style={{ height: `${(count / max) * 100}%` }}
            title={`${count} runs`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </div>
      <p className="muted">
        {hover == null
          ? `Each bar is a slice of ${result.trials} simulated runs. Seed ${result.seed}. Same seed, same result.`
          : `${result.primary.histogram.counts[hover]} runs landed between ${fmt(result.primary.histogram.edges[hover])} and ${fmt(result.primary.histogram.edges[hover + 1])}.`}
      </p>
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
      {frame ? (
        <div style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h3 style={{ margin: 0 }}>A simulated day</h3>
            <button className="btn secondary" type="button" onClick={() => setPlaying((v) => !v)}>{playing ? "Pause" : "Play"}</button>
          </div>
          <p className="muted">Customers arrive, wait, get served, or leave. This is one day drawn from the model, not a recording of a real shop.</p>
          <svg className="chart" viewBox="0 0 320 120" role="img" aria-label="Cash through the simulated day">
            <path d={path} fill="none" stroke="#0f6b5c" strokeWidth="3" />
            <circle cx={dayX(step, day.length)} cy={dayY(frame.cash, day)} r="4" fill="#d4543c" />
          </svg>
          <div className="floor">
            <div className="meter"><span className="muted">Clock</span><div><b>{clock(frame.minute)}</b></div></div>
            <div className="meter"><span className="muted">In line</span><div><b>{frame.queue}</b></div></div>
            <div className="meter"><span className="muted">Being served</span><div><b>{frame.serving}</b></div></div>
            <div className="meter"><span className="muted">Served / left</span><div><b>{frame.served} / {frame.left}</b></div></div>
          </div>
          <div className="play" style={{ marginTop: 10 }}>{frame.note} · stock {fmt(frame.stock)} · cash {currency} {fmt(frame.cash)}</div>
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

function clock(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = Math.floor(minute % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function dayX(step: number, n: number): number {
  if (n <= 1) return 8;
  return 8 + (step / (n - 1)) * 304;
}

function dayY(cash: number, day: { cash: number }[]): number {
  const max = Math.max(...day.map((f) => f.cash), 1);
  return 108 - (cash / max) * 96;
}

function dayPath(values: number[]): string {
  if (!values.length) return "";
  const max = Math.max(...values, 1);
  return values
    .map((value, i) => {
      const x = values.length === 1 ? 8 : 8 + (i / (values.length - 1)) * 304;
      const y = 108 - (value / max) * 96;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

export async function downloadReport(title: string, result: SimulationResult, currency = "") {
  const bytes = await buildPdfReport(title, result, currency);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/\s+/g, "-").toLowerCase()}-daycast.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
