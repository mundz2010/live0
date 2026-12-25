"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, LoaderCircle, LockKeyhole, Shield, ShieldCheck, UserRoundCog, Users } from "lucide-react";

type ManagedUser = { id: string; email: string; status: string; emailVerified: boolean; createdAt: string; lastLoginAt: string | null; displayName: string | null; roles: string[] };
type AdminRole = { id: string; role: string; description: string; permissions: { key: string; description: string }[] };
type AuditEntry = { id: string; actorUserId: string | null; action: string; targetType: string | null; targetId: string | null; metadata: unknown; createdAt: string };

export function AdminUsersPanel({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const response = await fetch("/api/admin/users"); const result = await response.json().catch(() => ({})) as { users?: ManagedUser[]; error?: string }; if (!response.ok) throw new Error(result.error || "User list could not be loaded."); setUsers(result.users || []); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "User list could not be loaded."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const update = async (user: ManagedUser, action: "status" | "role", value: string) => {
    const grant = value === "grant" || value === "active";
    const description = action === "status" ? `${grant ? "Unlock" : "Lock"} ${user.email}?` : `${grant ? "Grant" : "Revoke"} administrator role for ${user.email}?`;
    if (!window.confirm(`${description}${action === "role" ? " This changes access to privileged data." : ""}`)) return;
    setPending(user.id); setError(""); setNotice("");
    try {
      const payload = action === "status" ? { action, userId: user.id, status: grant ? "active" : "locked" } : { action, userId: user.id, role: "admin", grant };
      const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "User update failed.");
      setNotice("User change saved and audited."); await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "User update failed."); }
    finally { setPending(null); }
  };
  const admins = users.filter((user) => user.roles.includes("admin")).length;
  return <section className="admin-content"><div className="section-heading"><div><p className="eyebrow">ADMIN · ACCESS MANAGEMENT</p><h2>User management</h2><p>Lock accounts or grant/revoke privileged role assignments. Every change is audited.</p></div><button className="button button-outline" onClick={() => void load()}><Activity size={15} /> Refresh</button></div><div className="gov-metrics"><div className="metric-card"><span>Accounts loaded</span><strong>{loading ? "—" : users.length}</strong><small>Most recent 200</small></div><div className="metric-card"><span>Administrators</span><strong>{loading ? "—" : admins}</strong><small>Last admin cannot be removed</small></div><div className="metric-card"><span>Locked accounts</span><strong>{loading ? "—" : users.filter((user) => user.status !== "active").length}</strong><small>Sessions revoked on lock</small></div></div>{error && <div className="form-alert alert-error" role="alert">{error}</div>}{notice && <div className="form-alert alert-success" role="status">{notice}</div>}{loading ? <div className="loading-panel panel"><LoaderCircle className="spin" /> Loading users…</div> : users.length === 0 ? <div className="empty-panel panel"><Users size={22} /><b>No user accounts yet</b><span>New accounts appear here after registration.</span></div> : <div className="admin-user-list">{users.map((user) => { const isAdmin = user.roles.includes("admin"); const self = user.id === currentUserId; return <article className="admin-user-row panel" key={user.id}><div className="user-monogram">{(user.displayName || user.email).slice(0, 1).toUpperCase()}</div><div className="admin-user-main"><b>{user.displayName || user.email.split("@")[0]}</b><span>{user.email}</span><div className="user-tags"><span className={`account-state ${user.status === "active" ? "state-active" : "state-locked"}`}>{user.status}</span><span className={`account-state ${user.emailVerified ? "state-verified" : "state-pending"}`}>{user.emailVerified ? "Email verified" : "Email pending"}</span>{user.roles.map((role) => <span className="role-tag" key={role}>{role}</span>)}</div></div><div className="admin-user-meta"><small>Created {new Date(user.createdAt).toLocaleDateString()}</small><small>{user.lastLoginAt ? `Last login ${new Date(user.lastLoginAt).toLocaleString()}` : "Never signed in"}</small></div><div className="admin-user-actions"><button className={`button button-small ${isAdmin ? "button-danger" : "button-outline"}`} disabled={Boolean(pending) || self} onClick={() => void update(user, "role", isAdmin ? "revoke" : "grant")}>{pending === user.id ? <LoaderCircle size={14} className="spin" /> : <Shield size={14} />}{isAdmin ? "Revoke admin" : "Grant admin"}</button><button className="button button-quiet button-small" disabled={Boolean(pending) || self} onClick={() => void update(user, "status", user.status === "active" ? "locked" : "active")}>{user.status === "active" ? <><LockKeyhole size={14} /> Lock</> : <><ShieldCheck size={14} /> Unlock</>}</button>{self && <small className="self-note">Your account</small>}</div></article>; })}</div>}</section>;
}

export function RolePermissionsPanel() {
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => { void fetch("/api/admin/roles").then(async (response) => { const result = await response.json().catch(() => ({})) as { roles?: AdminRole[]; error?: string }; if (!response.ok) throw new Error(result.error || "Role data unavailable."); setRoles(result.roles || []); }).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Role data unavailable.")).finally(() => setLoading(false)); }, []);
  return <section className="admin-content"><div className="section-heading"><div><p className="eyebrow">ADMIN · RBAC</p><h2>Roles & permissions</h2><p>Effective permissions are evaluated server-side for every protected API.</p></div><UserRoundCog size={24} className="heading-mark" /></div>{error && <div className="form-alert alert-error">{error}</div>}{loading ? <div className="loading-panel panel"><LoaderCircle className="spin" /> Loading roles…</div> : <div className="role-grid">{roles.map((role) => <article className="role-card panel" key={role.id}><div className="role-card-top"><div className="role-symbol"><ShieldCheck size={19} /></div><span className="role-tag">{role.role}</span></div><h3>{role.role === "admin" ? "Administrator" : "Creator"}</h3><p>{role.description}</p><div className="permission-list">{role.permissions.length ? role.permissions.map((permission) => <div key={permission.key}><span className="permission-check">✓</span><div><b>{permission.key}</b><small>{permission.description}</small></div></div>) : <span>No permissions assigned.</span>}</div></article>)}</div>}<div className="inline-note"><Shield size={15} /> Role assignment is intentionally managed from User Management, where it is confirmed and written to the audit log.</div></section>;
}

export function AdminLogsPanel() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [action, setAction] = useState("");
  const [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = async () => {
    setLoading(true); setError("");
    const params = new URLSearchParams(); if (action) params.set("action", action); if (userId) params.set("userId", userId);
    try { const response = await fetch(`/api/admin/logs?${params}`); const result = await response.json().catch(() => ({})) as { logs?: AuditEntry[]; error?: string }; if (!response.ok) throw new Error(result.error || "Audit logs unavailable."); setLogs(result.logs || []); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Audit logs unavailable."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  return <section className="admin-content"><div className="section-heading"><div><p className="eyebrow">ADMIN · OBSERVABILITY</p><h2>System audit logs</h2><p>Authentication and administrative audit entries. Secrets and raw session tokens are not displayed.</p></div><Activity size={24} className="heading-mark" /></div><div className="log-filters panel"><label>Action contains<input value={action} onChange={(event) => setAction(event.target.value)} placeholder="auth.login, admin.user…" /></label><label>User ID<input value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="Optional UUID" /></label><button className="button button-primary button-small" onClick={() => void load()} disabled={loading}>{loading ? <LoaderCircle size={14} className="spin" /> : <Activity size={14} />} Apply filters</button></div>{error && <div className="form-alert alert-error">{error}</div>}{loading ? <div className="loading-panel panel"><LoaderCircle className="spin" /> Loading audit events…</div> : logs.length === 0 ? <div className="empty-panel panel"><Activity size={22} /><b>No audit entries found</b><span>Actions will appear here when activity has been recorded.</span></div> : <div className="audit-table-wrap panel"><table className="audit-table"><thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Time</th></tr></thead><tbody>{logs.map((log) => <tr key={log.id}><td><span className="audit-action">{log.action}</span></td><td className="mono-cell">{log.actorUserId?.slice(0, 12) || "System"}</td><td>{log.targetType || "—"} <small>{log.targetId?.slice(0, 12)}</small></td><td>{new Date(log.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div>}</section>;
}
