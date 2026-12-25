"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CircleAlert, LoaderCircle, ShieldCheck } from "lucide-react";

export function VerifyEmail({ token }: { token: string | undefined }) {
  const [state, setState] = useState<{ loading: boolean; message: string; ok: boolean | null }>({ loading: Boolean(token), message: token ? "Verifying your email link…" : "No verification token was provided.", ok: token ? null : false });
  useEffect(() => {
    if (!token) return;
    let active = true;
    void fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (response) => ({ response, body: await response.json().catch(() => ({})) as { message?: string; error?: string } }))
      .then(({ response, body }) => { if (active) setState({ loading: false, message: response.ok ? body.message || "Email verified." : body.error || "Verification failed.", ok: response.ok }); })
      .catch(() => { if (active) setState({ loading: false, message: "Could not verify this email link. Try again later.", ok: false }); });
    return () => { active = false; };
  }, [token]);
  return <main className="public-page"><section className="public-card verification-card"><div className="public-brand"><span className="brand-symbol small-symbol"><i /><i /><i /></span> LIVE TIKTOK GAME STUDIO</div><div className={`verification-icon ${state.ok ? "is-success" : state.ok === false ? "is-error" : ""}`}>{state.loading ? <LoaderCircle className="spin" size={27} /> : state.ok ? <CheckCircle2 size={27} /> : state.ok === false ? <CircleAlert size={27} /> : <ShieldCheck size={27} />}</div><p className="eyebrow">ACCOUNT SECURITY</p><h1>Email verification</h1><p className="verification-message" role="status">{state.message}</p><div className="policy-actions"><Link className="button button-primary" href="/">Return to studio</Link><Link className="button button-quiet" href="/privacy">Privacy notice</Link></div></section></main>;
}
