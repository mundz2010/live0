"use client";

import { FormEvent, useState } from "react";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, X } from "lucide-react";

type AuthUser = { id: string; email: string; displayName: string; roles?: string[] };
type Mode = "login" | "register" | "forgot";
type Props = { open: boolean; initialMode?: Mode; googleEnabled: boolean; onClose: () => void; onAuthenticated: (user: AuthUser) => void };

export function AuthDialog({ open, initialMode = "login", googleEnabled, onClose, onAuthenticated }: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  if (!open) return null;

  const title = mode === "login" ? "Welcome back" : mode === "register" ? "Create your studio account" : "Recover your account";
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(""); setMessage(""); setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : mode === "register" ? "/api/auth/register" : "/api/auth/password/forgot";
      const payload = mode === "login" ? { email, password } : mode === "register" ? { email, password, displayName, termsAccepted } : { email };
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json().catch(() => ({})) as { error?: string; message?: string; user?: AuthUser; emailDeliveryConfigured?: boolean };
      if (!response.ok) throw new Error(result.error || "Request could not be completed.");
      if (mode === "login" && result.user) { onAuthenticated(result.user); onClose(); return; }
      if (mode === "register") {
        setMessage(result.message || "Account created.");
        if (!result.emailDeliveryConfigured) setMessage(`${result.message || "Account created."} Email delivery is not configured yet; the account remains unverified.`);
        setMode("login");
      } else if (mode === "forgot") {
        setMessage(result.message || "If the account can be recovered, instructions will be sent when email is configured.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed. Try again.");
    } finally { setLoading(false); }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-dialog-title">
        <button className="modal-close icon-button" onClick={onClose} aria-label="Close dialog"><X size={18} /></button>
        <div className="auth-mark"><span className="brand-symbol small-symbol"><i /><i /><i /></span><span>LIVE TIKTOK <b>GAME STUDIO</b></span></div>
        <div className="auth-heading"><div className="auth-lock"><LockKeyhole size={19} /></div><h2 id="auth-dialog-title">{title}</h2><p>{mode === "login" ? "Sign in to your creator workspace." : mode === "register" ? "Your games, mappings and event history in one place." : "We will send a time-limited reset link if the account is eligible."}</p></div>
        {mode !== "forgot" && <button className="button button-google" type="button" disabled={!googleEnabled} onClick={() => { if (googleEnabled) window.location.assign("/api/auth/google/start"); }}><span className="google-g">G</span>{googleEnabled ? "Continue with Google" : "Google sign-in not configured"}</button>}
        {!googleEnabled && mode !== "forgot" && <p className="auth-provider-note">An administrator must configure Google OAuth credentials for this deployment.</p>}
        {mode !== "forgot" && <div className="auth-divider"><span /> or use email <span /></div>}
        <form className="auth-form" onSubmit={submit}>
          {mode === "register" && <label>Display name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={80} autoComplete="name" placeholder="How should we address you?" required /></label>}
          <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={320} placeholder="you@example.com" required /></label>
          {mode !== "forgot" && <label>Password <span className="field-hint">{mode === "register" ? "At least 12 characters" : ""}</span><div className="password-field"><input type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={mode === "register" ? 12 : 1} maxLength={128} required /><button className="password-visibility" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>}
          {mode === "register" && <label className="consent-check"><input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} required /><span>I have read and agree to the <a href="/terms" target="_blank" rel="noreferrer">Terms of Use</a> and acknowledge the <a href="/privacy" target="_blank" rel="noreferrer">Privacy Notice</a>.</span></label>}
          {mode === "login" && <button className="auth-text-link forgot-link" type="button" onClick={() => { setMode("forgot"); setError(""); setMessage(""); }}>Forgot password?</button>}
          {error && <div className="form-alert alert-error" role="alert">{error}</div>}
          {message && <div className="form-alert alert-success" role="status">{message}</div>}
          <button className="button button-primary auth-submit" type="submit" disabled={loading}>{loading ? <span className="button-spinner" /> : null}{loading ? "Please wait…" : mode === "login" ? "Sign in" : mode === "register" ? "Create account" : "Send reset instructions"}</button>
        </form>
        <div className="auth-footer">
          {mode === "login" ? <>New to the studio? <button className="auth-text-link" onClick={() => { setMode("register"); setError(""); setMessage(""); }}>Create an account</button></> : mode === "register" ? <>Already have an account? <button className="auth-text-link" onClick={() => { setMode("login"); setError(""); setMessage(""); }}>Sign in</button></> : <button className="auth-text-link back-link" onClick={() => { setMode("login"); setError(""); setMessage(""); }}><ArrowLeft size={14} /> Back to sign in</button>}
        </div>
        <p className="auth-security-note">Passwords are hashed server-side. Sessions use revocable, HttpOnly cookies.</p>
      </section>
    </div>
  );
}
