"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface Item {
  id?: string;
  title: string;
  blurb: string;
  creator?: string;
  creator_name?: string;
  sample?: boolean;
  rating?: number | null;
  votes?: number;
  remix_count?: number;
}

export default function GalleryPage() {
  const [templates, setTemplates] = useState<Item[]>([]);
  const [community, setCommunity] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch("/api/gallery");
    if (!response.ok) throw new Error("Gallery unavailable");
    const data = await response.json();
    setTemplates(data.templates ?? []);
    setCommunity(data.community ?? []);
  }

  useEffect(() => {
    load().catch(() => setError("The marketplace needs the app server. Sample templates are still on the try page."));
  }, []);

  async function act(listingId: string, action: "rate" | "remix", stars?: number) {
    setError("");
    const response = await fetch("/api/gallery", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ listingId, action, stars }),
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
      window.location.href = "/login";
      return;
    }
    if (!response.ok) {
      setError(body.error || "Could not update the listing.");
      return;
    }
    if (action === "remix") {
      setMessage(`Saved “${body.name}” to your workspace.`);
      return;
    }
    await load();
  }

  return (
    <main className="wrap">
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
        <nav className="nav"><Link href="/try">Try</Link><Link href="/app">Workspace</Link></nav>
      </header>
      <h1 style={{ fontFamily: "var(--serif)", fontWeight: 600 }}>Marketplace</h1>
      <p className="muted">Start from a sample, or remix a model someone chose to list. Ratings are from signed-in accounts.</p>
      {error ? <div className="banner bad">{error}</div> : null}
      {message ? <div className="banner ok">{message}</div> : null}
      <div className="grid">
        {templates.map((item) => (
          <Link key={item.id} href={`/try?template=${item.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
            <span className="tag">Sample template</span>
            <h3>{item.title}</h3>
            <p>{item.blurb}</p>
          </Link>
        ))}
      </div>
      <h2 style={{ fontFamily: "var(--serif)", fontWeight: 600 }}>Creator listings</h2>
      {community.length === 0 ? <p className="muted">No community listings yet. Publish one from your workspace.</p> : null}
      <div className="grid">
        {community.map((item) => (
          <article key={item.id} className="card">
            <span className="tag">Creator listing</span>
            <h3>{item.title}</h3>
            <p>{item.blurb}</p>
            <p className="muted">Listed by {item.creator_name}. {item.votes ? `${item.rating?.toFixed(1)} from ${item.votes} ratings` : "No ratings yet"}. {item.remix_count ?? 0} remixes.</p>
            <div className="stars">
              {[1, 2, 3, 4, 5].map((stars) => (
                <button key={stars} type="button" aria-label={`Rate ${stars}`} onClick={() => item.id && act(item.id, "rate", stars)}>{stars}</button>
              ))}
            </div>
            <button className="btn secondary" type="button" onClick={() => item.id && act(item.id, "remix")}>Remix into my workspace</button>
          </article>
        ))}
      </div>
    </main>
  );
}
