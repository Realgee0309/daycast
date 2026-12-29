"use client";

import Link from "next/link";
import { useState } from "react";

export default function ResetPage() {
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");

  return (
    <main className="wrap" style={{ maxWidth: 460 }}>
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
      </header>
      <form className="panel" onSubmit={async (event) => {
        event.preventDefault();
        const token = new URLSearchParams(window.location.search).get("token") || "";
        const response = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ newPassword: password, token }),
        });
        setNote(response.ok ? "Password updated. You can sign in." : "That reset link is not valid.");
      }}>
        <h2>Choose a new password</h2>
        <div className="field"><label>New password</label><input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        <button className="btn">Save password</button>
        {note ? <p>{note}</p> : null}
        <p className="muted"><Link href="/login">Sign in</Link></p>
      </form>
    </main>
  );
}
