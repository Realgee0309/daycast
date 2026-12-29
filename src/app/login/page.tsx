"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, password }),
    });
    setBusy(false);
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(body.message || "Could not sign in. Check the email and password.");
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
        <h2>Sign in</h2>
        {error ? <div className="banner bad">{error}</div> : null}
        <div className="field"><label>Email</label><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required /></div>
        <div className="field"><label>Password</label><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required /></div>
        <button className="btn" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="muted">No account yet? <Link href="/signup">Create one</Link></p>
        <p className="muted"><Link href="/forgot">Forgot password</Link></p>
      </form>
    </main>
  );
}
