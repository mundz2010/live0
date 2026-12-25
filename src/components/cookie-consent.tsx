"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie, ShieldCheck, SlidersHorizontal, X } from "lucide-react";

type Choices = { necessary: true; analytics: boolean; marketing: boolean; functional: boolean };
const STORAGE_KEY = "studio-cookie-choice-v2026-01";
const ID_KEY = "studio-consent-id";
const defaults: Choices = { necessary: true, analytics: false, marketing: false, functional: false };

export function CookieConsent({ forceOpen, onClose }: { forceOpen: boolean; onClose: () => void }) {
  const [visible, setVisible] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [choices, setChoices] = useState<Choices>(defaults);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) { setChoices({ ...defaults, ...JSON.parse(saved), necessary: true }); setVisible(false); }
      else setVisible(true);
    } catch { setVisible(true); }
  }, []);
  useEffect(() => { if (forceOpen) { setVisible(true); setCustomizing(true); } }, [forceOpen]);

  const save = async (next: Choices) => {
    setSaving(true); setError("");
    try {
      let anonymousId = localStorage.getItem(ID_KEY);
      if (!anonymousId) { anonymousId = crypto.randomUUID(); localStorage.setItem(ID_KEY, anonymousId); }
      const response = await fetch("/api/cookie-preferences", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ anonymousId, analytics: next.analytics, marketing: next.marketing, functional: next.functional }) });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(result.error || "Server could not save your choice.");
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setChoices(next); setVisible(false); setCustomizing(false); onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save your cookie preference.");
    } finally { setSaving(false); }
  };
  if (!visible) return null;

  return <div className="consent-layer"><section className={`consent-card ${customizing ? "consent-expanded" : ""}`} role="dialog" aria-modal="true" aria-labelledby="consent-title"><div className="consent-top"><span className="consent-icon"><Cookie size={19} /></span><div><p className="eyebrow">YOUR PRIVACY CHOICES</p><h2 id="consent-title">A little control, your way.</h2></div>{forceOpen && <button className="icon-button consent-close" aria-label="Close cookie settings" onClick={() => { setVisible(false); setCustomizing(false); onClose(); }}><X size={17} /></button>}</div><p className="consent-copy">We use essential storage to keep this site working. Optional analytics, marketing and functional cookies remain off unless you choose them. No tracking scripts are currently loaded by this app.</p>
    {customizing && <div className="consent-options"><div className="consent-option"><div><b>Necessary</b><small>Security and core site operation. Always on.</small></div><span className="always-on"><ShieldCheck size={15} /> Required</span></div>{(["analytics", "marketing", "functional"] as const).map((key) => <label key={key} className="consent-option"><div><b>{key[0].toUpperCase() + key.slice(1)}</b><small>{key === "analytics" ? "Understand product usage." : key === "marketing" ? "Marketing measurement and personalization." : "Remember optional interface choices."}</small></div><input type="checkbox" checked={choices[key]} onChange={(event) => setChoices((current) => ({ ...current, [key]: event.target.checked }))} /></label>)}</div>}
    {error && <p className="consent-error" role="alert">{error}</p>}
    <div className="consent-actions"><button className="button button-primary" onClick={() => void save({ necessary: true, analytics: true, marketing: true, functional: true })} disabled={saving}>{saving ? "Saving…" : "Accept all"}</button><button className="button button-quiet" onClick={() => void save(defaults)} disabled={saving}>Reject optional</button>{customizing ? <button className="button button-outline" onClick={() => void save({ ...choices, necessary: true })} disabled={saving}><ShieldCheck size={15} /> Save choices</button> : <button className="button button-outline" onClick={() => setCustomizing(true)}><SlidersHorizontal size={15} /> Customize</button>}</div>
    <div className="consent-foot"><span>Policy version 2026-01</span><Link href="/cookies">Cookie policy</Link></div></section></div>;
}
