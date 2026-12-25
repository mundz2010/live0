"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, FileCheck2, LoaderCircle, Save, ShieldAlert, ShieldCheck } from "lucide-react";

type Section = "legal" | "security";
type Item = { itemKey: string; category: string; title: string; description: string; status: string; checkedBy: string | null; checkedAt: string | null; notes?: string | null; result?: string | null; severity?: string; verification?: string; evidence?: unknown };
type HistoryEntry = { id: string; action: string; targetId: string | null; createdAt: string; metadata: unknown };
type Summary = { total: number; checked: number; notChecked: number; notPassed: number; passed: number; needsVerification: number; highRisk?: number };
const statuses = ["not_checked", "pass", "fail", "needs_verification", "not_applicable"] as const;
const statusLabel: Record<string, string> = { not_checked: "Not checked", pass: "Pass", fail: "Fail", needs_verification: "Needs verification", not_applicable: "Not applicable" };

function evidenceString(evidence: unknown): string {
  return Array.isArray(evidence) ? evidence.filter((entry): entry is string => typeof entry === "string").join("\n") : "";
}

export function GovernancePanel({ section }: { section: Section }) {
  const [items, setItems] = useState<Item[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [category, setCategory] = useState("all");
  const [drafts, setDrafts] = useState<Record<string, { status: string; note: string; evidence: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/admin/governance?section=${section}`);
      const result = await response.json().catch(() => ({})) as { items?: Item[]; history?: HistoryEntry[]; summary?: Summary; error?: string };
      if (!response.ok) throw new Error(result.error || "Center could not be loaded.");
      const nextItems = result.items || [];
      setItems(nextItems); setHistory(result.history || []); setSummary(result.summary || null);
      setDrafts(Object.fromEntries(nextItems.map((item) => [item.itemKey, { status: item.status, note: section === "legal" ? item.notes || "" : item.result || "", evidence: evidenceString(item.evidence) }])));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Center could not be loaded."); }
    finally { setLoading(false); }
  }, [section]);
  useEffect(() => { void load(); }, [load]);

  const categories = [...new Set(items.map((item) => item.category))];
  const visibleItems = category === "all" ? items : items.filter((item) => item.category === category);
  const updateDraft = (key: string, patch: Partial<{ status: string; note: string; evidence: string }>) => setDrafts((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  const saveItem = async (item: Item) => {
    const draft = drafts[item.itemKey];
    if (!draft) return;
    setSaving(item.itemKey); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/governance", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section, itemKey: item.itemKey, status: draft.status, ...(section === "legal" ? { notes: draft.note } : { result: draft.note }), evidence: draft.evidence.split("\n").map((line) => line.trim()).filter(Boolean) }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Checklist item could not be updated.");
      setNotice(`${item.title} updated. Review status is recorded, not treated as legal certification.`);
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Checklist item could not be updated."); }
    finally { setSaving(null); }
  };

  return <div className="governance-wrap">
    <div className="governance-intro panel"><div className="governance-intro-icon">{section === "legal" ? <FileCheck2 size={22} /> : <ShieldCheck size={22} />}</div><div><p className="eyebrow">ADMIN CENTER · {section === "legal" ? "LEGAL REVIEW" : "SECURITY REVIEW"}</p><h2>{section === "legal" ? "Legal Center" : "Security Center"}</h2><p>{section === "legal" ? "Review obligations against the actual product, operating regions and current law. This checklist is not legal advice." : "Record what has actually been tested. A code change or build does not by itself establish a passed control."}</p></div><a className="button button-outline export-button" href={`/api/admin/governance/export?section=${section}`}><Download size={15} /> Export CSV</a></div>
    <div className="gov-metrics"><div className="metric-card"><span>Total items</span><strong>{summary?.total ?? "—"}</strong><small>Checklist scope</small></div><div className="metric-card"><span>Reviewed</span><strong>{summary?.checked ?? "—"}</strong><small>Human review recorded</small></div><div className="metric-card metric-warning"><span>Not passed</span><strong>{summary?.notPassed ?? "—"}</strong><small>Open, failed or needs review</small></div>{section === "security" && <div className="metric-card metric-critical"><span>Critical open</span><strong>{summary?.highRisk ?? "—"}</strong><small>Critical items not marked pass</small></div>}</div>
    <div className="governance-toolbar panel"><div><b>Review register</b><span>{items.length} control items · default state is not checked</span></div><div className="gov-toolbar-actions"><label className="sr-only" htmlFor="gov-filter">Filter by category</label><select id="gov-filter" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All groups</option>{categories.map((name) => <option key={name}>{name}</option>)}</select><button className="icon-button" aria-label="Refresh checklist" onClick={() => void load()}><LoaderCircle size={16} className={loading ? "spin" : ""} /></button></div></div>
    {error && <div className="form-alert alert-error" role="alert">{error}</div>}{notice && <div className="form-alert alert-success" role="status">{notice}</div>}
    {loading ? <div className="loading-panel panel"><LoaderCircle className="spin" /> Loading checklist…</div> : visibleItems.length === 0 ? <div className="empty-panel panel"><ShieldAlert size={22} /><b>No checklist items in this group</b><span>Try another category.</span></div> : <div className="checklist-list">{visibleItems.map((item) => { const draft = drafts[item.itemKey] || { status: item.status, note: "", evidence: "" }; return <article className="checklist-card panel" key={item.itemKey}><div className="checklist-head"><div className="checklist-title"><span className={`checklist-status status-${item.status}`}>{statusLabel[item.status] || item.status.replaceAll("_", " ")}</span>{item.severity && <span className={`severity-pill severity-${item.severity}`}>{item.severity}</span>}<span className="checklist-group">{item.category}</span><h3>{item.title}</h3><p>{item.description}</p>{item.verification && <div className="verification-hint"><b>How to verify</b><span>{item.verification}</span></div>}</div><div className="review-meta">{item.checkedAt ? <>Reviewed<br />{new Date(item.checkedAt).toLocaleString()}</> : "No review recorded"}</div></div><div className="checklist-edit"><label>Status<select value={draft.status} onChange={(event) => updateDraft(item.itemKey, { status: event.target.value })}>{statuses.map((value) => <option key={value} value={value}>{statusLabel[value]}</option>)}</select></label><label>{section === "legal" ? "Reviewer notes" : "Test result"}<textarea rows={2} maxLength={4000} value={draft.note} onChange={(event) => updateDraft(item.itemKey, { note: event.target.value })} placeholder={section === "legal" ? "What was reviewed, by whom, and what remains uncertain?" : "Record the test performed and its actual result."} /></label><label>Evidence references (one URL or record ID per line)<textarea rows={2} maxLength={6000} value={draft.evidence} onChange={(event) => updateDraft(item.itemKey, { evidence: event.target.value })} placeholder="https://… or internal evidence reference" /></label><div className="checklist-actions"><span>{item.checkedBy ? `Reviewed by ${item.checkedBy.slice(0, 8)}…` : "Reviewer will be recorded on save"}</span><button className="button button-primary button-small" onClick={() => void saveItem(item)} disabled={saving === item.itemKey}>{saving === item.itemKey ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} Save review</button></div></div></article>; })}</div>}
    <section className="review-history panel"><div className="section-heading"><div><p className="eyebrow">CHANGE TRAIL</p><h3>Recent review history</h3></div><span className="history-count">{history.length} entries</span></div>{history.length ? <div className="history-list">{history.map((entry) => <div className="history-row" key={entry.id}><span className="history-mark"><FileCheck2 size={14} /></span><div><b>{entry.targetId || entry.action}</b><small>{entry.action.replaceAll("_", " ")}</small></div><time>{new Date(entry.createdAt).toLocaleString()}</time></div>)}</div> : <div className="empty-inline">No review changes have been recorded.</div>}</section>
  </div>;
}
