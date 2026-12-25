"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CircleAlert, LockKeyhole } from "lucide-react";

export function ResetPassword({ token }: { token: string | undefined }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setMessage("");
    if (!token) { setError("The password reset link is missing its token."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setLoading(true);
    try {
      const response = await fetch("/api/auth/password/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password }) });
      const result = await response.json().catch(() => ({})) as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error || "Password reset failed.");
      setMessage(result.message || "Password updated. Sign in again.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Password reset failed."); }
    finally { setLoading(false); }
  };
  return <main className="public-page"><section className="public-card verification-card"><div className="public-brand"><span className="brand-symbol small-symbol"><i /><i /><i /></span> LIVE TIKTOK GAME STUDIO</div><div className="verification-icon"><LockKeyhole size={26} /></div><p className="eyebrow">ACCOUNT SECURITY</p><h1>Choose a new password</h1><p className="verification-message">Use at least 12 characters. After the change, sign in again on this device.</p><form className="auth-form reset-form" onSubmit={submit}><label>New password<input type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label><label>Confirm new password<input type="password" minLength={12} maxLength={128} autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required /></label>{error && <div className="form-alert alert-error"><CircleAlert size={16} />{error}</div>}{message && <div className="form-alert alert-success"><CheckCircle2 size={16} />{message}</div>}<button className="button button-primary auth-submit" disabled={loading || !token}>{loading ? "Updating…" : "Update password"}</button></form><div className="policy-actions"><Link className="button button-quiet" href="/">Return to studio</Link></div></section></main>;
}
