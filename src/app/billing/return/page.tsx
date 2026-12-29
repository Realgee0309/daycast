"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export default function BillingReturnPage() {
  const [note, setNote] = useState("Checking the payment…");

  useEffect(() => {
    const reference = new URLSearchParams(window.location.search).get("reference") || new URLSearchParams(window.location.search).get("trxref") || "";
    if (!reference) {
      setNote("No payment reference was returned.");
      return;
    }
    fetch(`/api/billing/return?reference=${encodeURIComponent(reference)}`, { credentials: "include" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "Could not confirm the payment.");
        setNote(body.paid ? "Payment confirmed. Your plan is updated." : "Paystack has not confirmed this payment yet.");
      })
      .catch((err) => setNote(err instanceof Error ? err.message : "Could not confirm the payment."));
  }, []);

  return (
    <main className="wrap" style={{ maxWidth: 520 }}>
      <header className="top">
        <Link className="brand" href="/"><i className="mark" /><strong>Daycast</strong></Link>
      </header>
      <div className="panel">
        <h2>Payment</h2>
        <p>{note}</p>
        <Link className="btn" href="/app">Back to workspace</Link>
      </div>
    </main>
  );
}
