"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name, email, password }),
    });
    setBusy(false);
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(body.message || "Could not create the account.");
      return;
    }
    router.push("/app");
  }

  return (
    <main className="wrap" style={{ maxWidth: 460 }}>
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
      </header>
      <form className="panel" onSubmit={onSubmit}>
        <h2>Create your account</h2>
        <p className="muted">Your models stay in your workspace. Other accounts cannot open them.</p>
        {error ? <div className="banner bad">{error}</div> : null}
        <div className="field"><label>Your name</label><input value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div className="field"><label>Email</label><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required /></div>
        <div className="field"><label>Password, at least 8 characters</label><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" minLength={8} required /></div>
        <button className="btn accent" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
        <p className="muted">Already registered? <Link href="/login">Sign in</Link></p>
      </form>
    </main>
  );
}
