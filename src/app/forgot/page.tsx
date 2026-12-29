"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export default function ForgotPage() {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [mailOn, setMailOn] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/account/mail").then((r) => r.json()).then((body) => setMailOn(Boolean(body.configured))).catch(() => setMailOn(false));
  }, []);

  return (
    <main className="wrap" style={{ maxWidth: 460 }}>
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
      </header>
      <form className="panel" onSubmit={async (event) => {
        event.preventDefault();
        if (!mailOn) {
          setNote("Password reset email is not connected. Sign in if you still know the password, or create a new account.");
          return;
        }
        const response = await fetch("/api/auth/request-password-reset", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, redirectTo: `${window.location.origin}/reset` }),
        });
        setNote(response.ok ? "If that email has an account, a reset link is on its way." : "Could not start a reset.");
      }}>
        <h2>Forgot password</h2>
        {mailOn === false ? <div className="banner">Email is not connected, so Daycast cannot send a reset link yet.</div> : null}
        <div className="field"><label>Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <button className="btn">Send reset link</button>
        {note ? <p>{note}</p> : null}
        <p className="muted"><Link href="/login">Back to sign in</Link></p>
      </form>
    </main>
  );
}
