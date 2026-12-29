"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import type { DaycastModel } from "@/engine/model";
import { distMean } from "@/engine/distributions";

interface Snapshot {
  model: DaycastModel;
  plain: string[];
  recommendation: { headline: string; detail: string; action: string };
  primary: { label: string; p10: number; p50: number; p90: number; probGoal: number | null };
  sharedBy: string;
}

export default function SharePage() {
  const params = useParams<{ token: string }>();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [model, setModel] = useState<DaycastModel | null>(null);
  const [live, setLive] = useState<Snapshot["primary"] | null>(null);
  const [plain, setPlain] = useState<string[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/public/share/${params.token}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Share link not found.");
        setSnapshot(data.snapshot);
        setModel(data.snapshot.model);
        setLive(data.snapshot.primary);
        setPlain(data.snapshot.plain);
      })
      .catch((err) => setError(err.message));
  }, [params.token]);

  async function rerun() {
    if (!model) return;
    const response = await fetch(`/api/public/share/${params.token}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "Could not rerun.");
      return;
    }
    setLive(data.primary);
    setPlain(data.plain);
  }

  if (error) return <main className="wrap"><p className="banner bad">{error}</p></main>;
  if (!snapshot || !model || !live) return <main className="wrap"><p>Opening shared result…</p></main>;

  return (
    <main className="wrap">
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
        <Link href="/signup">Remix into your account</Link>
      </header>
      <div className="banner">Shared by {snapshot.sharedBy}. You can change the numbers and run it again. This does not edit the owner’s saved model.</div>
      <div className="panel">
        <h2>{model.name}</h2>
        <p className="odds">{snapshot.recommendation.headline}</p>
        <div className="fields">
          {model.inputs.slice(0, 6).map((input) => (
            <div className="field" key={input.id}>
              <label>{input.label}</label>
              <input
                type="number"
                defaultValue={distMean(input.dist)}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setModel((current) => {
                    if (!current) return current;
                    const next = structuredClone(current);
                    const target = next.inputs.find((item) => item.id === input.id);
                    if (!target) return current;
                    if (target.dist.kind === "fixed") target.dist.value = value;
                    else if (target.dist.mode != null) target.dist.mode = value;
                    else if (target.dist.mean != null) target.dist.mean = value;
                    else if (target.dist.median != null) target.dist.median = value;
                    return next;
                  });
                }}
              />
            </div>
          ))}
        </div>
        <button className="btn copper" onClick={rerun}>Run this version</button>
        <div className="stats">
          <div className="stat"><b>{live.p10.toFixed(0)}</b><span>Cautious {live.label}</span></div>
          <div className="stat"><b>{live.p50.toFixed(0)}</b><span>Middle</span></div>
          <div className="stat"><b>{live.p90.toFixed(0)}</b><span>Strong</span></div>
          <div className="stat"><b>{live.probGoal == null ? "—" : `${Math.round(live.probGoal * 100)}%`}</b><span>Chance of the goal</span></div>
        </div>
        <ul>{plain.map((line) => <li key={line}>{line}</li>)}</ul>
      </div>
    </main>
  );
}
