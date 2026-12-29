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
}

export default function GalleryPage() {
  const [templates, setTemplates] = useState<Item[]>([]);
  const [community, setCommunity] = useState<Item[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/gallery")
      .then(async (response) => {
        if (!response.ok) throw new Error("Gallery unavailable");
        return response.json();
      })
      .then((data) => {
        setTemplates(data.templates ?? []);
        setCommunity(data.community ?? []);
      })
      .catch(() => setError("The gallery needs the app server. Sample templates are still on the try page."));
  }, []);

  return (
    <main className="wrap">
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
        <nav className="nav"><Link href="/try">Try</Link><Link href="/app">Workspace</Link></nav>
      </header>
      <h1 style={{ fontFamily: "var(--serif)", fontWeight: 540 }}>Template gallery</h1>
      {error ? <div className="banner">{error}</div> : null}
      <div className="grid">
        {templates.map((item) => (
          <Link key={item.id} href={`/try?template=${item.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
            <span className="tag">Sample template</span>
            <h3>{item.title}</h3>
            <p>{item.blurb}</p>
          </Link>
        ))}
      </div>
      <h2 style={{ fontFamily: "var(--serif)", fontWeight: 540 }}>Community listings</h2>
      {community.length === 0 ? <p className="muted">No community listings yet. Publish one from your workspace.</p> : null}
      <div className="grid">
        {community.map((item) => (
          <article key={item.id} className="card">
            <span className="tag">Creator listing</span>
            <h3>{item.title}</h3>
            <p>{item.blurb}</p>
            <p className="muted">Listed by {item.creator_name}</p>
          </article>
        ))}
      </div>
    </main>
  );
}
