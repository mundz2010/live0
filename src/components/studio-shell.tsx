"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Bell, BookOpenCheck, Check, ChevronDown, ChevronRight,
  CircleHelp, Clock3, Command, Database, ExternalLink, FileCheck2, Gamepad2, Gift, Globe2, Headphones, History,
  LayoutDashboard, LoaderCircle, LockKeyhole, LogOut, Menu, Moon, Radio, RefreshCw, Search, Settings2, Shield,
  ShieldAlert, ShieldCheck, Sparkles, Sun, UserRound, Users, Workflow, X, Zap,
} from "lucide-react";
import { AuthDialog } from "@/components/auth-dialog";
import { CookieConsent } from "@/components/cookie-consent";
import { AdminLogsPanel, AdminUsersPanel, RolePermissionsPanel } from "@/components/admin-panels";
import { GovernancePanel } from "@/components/governance-panel";
import { SnakeArena } from "@/components/snake-arena";

type View = "overview" | "games" | "game" | "monitor" | "mappings" | "history" | "statistics" | "integrations" | "account" | "legal" | "security" | "users" | "roles" | "logs";
type AuthUser = { id: string; email: string; displayName: string; roles: string[] };
type Game = { id: string; slug: string; name: string; description: string; category: string; status: string };
type DashboardStats = { activeSessions: number; eventsToday: number; giftMappings: number };
type IntegrationStatus = { providerId: string | null; ingressConfigured: boolean; providerVerified: boolean; status: string; note: string; accounts: { id: string; provider: string; handle: string | null; status: string; connectedAt: string | null }[] };
type Mapping = { id: string; gameId: string; gameName: string; provider: string; giftKey: string; action: unknown; enabled: boolean; createdAt: string };
type StudioEvent = { id: string; liveEventId: string | null; source: string; kind: string; message: string; severity: string; details: unknown; createdAt: string };
type GameSession = { id: string; gameId: string; gameName: string; status: string; settings: unknown; startedAt: string | null; endedAt: string | null; createdAt: string };
type Profile = { email: string; emailVerified: boolean; displayName: string; timezone: string; locale: string; createdAt: string };
type PrivacyRequest = { id: string; requestType: string; status: string; notes: string | null; createdAt: string; resolvedAt: string | null };
type ActiveNav = { key: View; label: string; icon: typeof LayoutDashboard };

const workspaceNav: ActiveNav[] = [
  { key: "overview", label: "Tổng quan", icon: LayoutDashboard },
  { key: "games", label: "Game Library", icon: Gamepad2 },
  { key: "monitor", label: "LIVE Monitor", icon: Radio },
  { key: "mappings", label: "Gift Mapping", icon: Gift },
  { key: "history", label: "Lịch sử sự kiện", icon: History },
  { key: "statistics", label: "Thống kê", icon: BarChart3 },
];
const platformNav: ActiveNav[] = [
  { key: "integrations", label: "Tích hợp", icon: Workflow },
  { key: "account", label: "Tài khoản", icon: Settings2 },
];
const adminNav: ActiveNav[] = [
  { key: "users", label: "Quản lý người dùng", icon: Users },
  { key: "roles", label: "Roles & Permission", icon: Shield },
  { key: "legal", label: "Legal Center", icon: FileCheck2 },
  { key: "security", label: "Security Center", icon: ShieldCheck },
  { key: "logs", label: "System Logs", icon: Activity },
];

async function fetchData<T>(path: string): Promise<{ ok: boolean; data: T }> {
  const response = await fetch(path, { cache: "no-store" });
  const data = await response.json().catch(() => ({})) as T;
  return { ok: response.ok, data };
}

function iconTone(index: number) { return ["mint", "violet", "orange", "blue"][index % 4]; }
function statusText(status: string) {
  const labels: Record<string, string> = { not_checked: "Chưa kiểm tra", pass: "Đạt · đã rà soát", fail: "Không đạt", needs_verification: "Cần xác minh", not_applicable: "Không áp dụng", configured_unverified: "Đã cấu hình · chưa xác minh", not_configured: "Chưa cấu hình" };
  return labels[status] || status.replaceAll("_", " ");
}
function formatTime(date: string) { try { return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date)); } catch { return date; } }

function MetricCard({ icon: Icon, label, value, detail, tone, action }: { icon: typeof Activity; label: string; value: string | number; detail: string; tone: string; action?: () => void }) {
  return <button className={`metric-card metric-${tone} ${action ? "metric-clickable" : ""}`} onClick={action} disabled={!action}><div className="metric-card-top"><span className="metric-icon"><Icon size={18} /></span><span className="metric-indicator"><span /></span></div><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><span className="metric-detail">{detail}</span></button>;
}

function EmptyState({ icon: Icon, title, description, action, actionLabel }: { icon: typeof Activity; title: string; description: string; action?: () => void; actionLabel?: string }) {
  return <div className="empty-panel"><span className="empty-icon"><Icon size={21} /></span><b>{title}</b><span>{description}</span>{action && actionLabel && <button className="button button-outline button-small" onClick={action}>{actionLabel}<ArrowRight size={14} /></button>}</div>;
}

export function StudioShell() {
  const [view, setView] = useState<View>("overview");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [integration, setIntegration] = useState<IntegrationStatus | null>(null);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [events, setEvents] = useState<StudioEvent[]>([]);
  const [liveFeed, setLiveFeed] = useState<StudioEvent[]>([]);
  const [sessions, setSessions] = useState<GameSession[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [privacyRequests, setPrivacyRequests] = useState<PrivacyRequest[]>([]);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [emailDeliveryEnabled, setEmailDeliveryEnabled] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cookieSettingsOpen, setCookieSettingsOpen] = useState(false);
  const [activeGame, setActiveGame] = useState("snake-live");
  const [toast, setToast] = useState<{ message: string; kind: "success" | "error" | "info" } | null>(null);
  const [mappingGift, setMappingGift] = useState("");
  const [mappingProvider, setMappingProvider] = useState("");
  const [mappingAction, setMappingAction] = useState("spawn_food");
  const [mappingAmount, setMappingAmount] = useState(3);
  const [mappingSaving, setMappingSaving] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileTimezone, setProfileTimezone] = useState("UTC");
  const [profileLocale, setProfileLocale] = useState("vi");
  const [profileSaving, setProfileSaving] = useState(false);
  const [otherSessions, setOtherSessions] = useState<{ id: string; current: boolean; userAgent: string | null; createdAt: string; lastSeenAt: string; expiresAt: string }[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [privacyRequesting, setPrivacyRequesting] = useState(false);

  const notify = useCallback((message: string, kind: "success" | "error" | "info" = "info") => {
    setToast({ message, kind });
    window.setTimeout(() => setToast((current) => current?.message === message ? null : current), 4800);
  }, []);

  useEffect(() => {
    try { const savedTheme = localStorage.getItem("studio-theme"); if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme); } catch { /* optional preference */ }
    void fetchData<{ googleEnabled?: boolean; emailDeliveryConfigured?: boolean }>("/api/auth/config").then(({ data }) => { setGoogleEnabled(Boolean(data.googleEnabled)); setEmailDeliveryEnabled(Boolean(data.emailDeliveryConfigured)); });
    void fetchData<{ user?: AuthUser | null }>("/api/auth/me").then(({ data }) => { if (data.user) setUser(data.user); });
    void fetchData<{ games?: Game[] }>("/api/games").then(({ ok, data }) => { if (ok) setGames(data.games || []); else notify("Game catalog is temporarily unavailable.", "error"); }).catch(() => notify("Game catalog is temporarily unavailable.", "error")).finally(() => setLoadingCatalog(false));
    const params = new URLSearchParams(window.location.search);
    if (params.get("auth") === "google-success") { notify("Google sign-in complete.", "success"); window.history.replaceState({}, "", window.location.pathname); }
    if (params.get("auth") === "google-error") { notify("Google sign-in could not be completed. Check the OAuth configuration and account status.", "error"); window.history.replaceState({}, "", window.location.pathname); }
  }, [notify]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("studio-theme", theme); } catch { /* optional preference */ }
  }, [theme]);

  const loadWorkspace = useCallback(async (accountId: string) => {
    setWorkspaceLoading(true); setWorkspaceError("");
    const [dashboard, integrationResult, mappingResult, eventResult, sessionResult, profileResult, requestResult, sessionListResult] = await Promise.all([
      fetchData<{ stats?: DashboardStats; error?: string }>("/api/dashboard"),
      fetchData<{ providerId?: string | null; ingressConfigured?: boolean; providerVerified?: boolean; status?: string; note?: string; accounts?: IntegrationStatus["accounts"]; error?: string }>("/api/integrations"),
      fetchData<{ mappings?: Mapping[]; error?: string }>("/api/gift-mappings"),
      fetchData<{ events?: StudioEvent[]; error?: string }>("/api/events"),
      fetchData<{ sessions?: GameSession[]; error?: string }>("/api/live-sessions"),
      fetchData<{ profile?: Profile; error?: string }>("/api/profile"),
      fetchData<{ requests?: PrivacyRequest[]; error?: string }>("/api/privacy-requests"),
      fetchData<{ sessions?: typeof otherSessions; error?: string }>("/api/auth/sessions"),
    ]);
    if (user?.id !== accountId) return;
    const problems: string[] = [];
    if (dashboard.ok && dashboard.data.stats) setStats(dashboard.data.stats); else problems.push(dashboard.data.error || "Dashboard stats unavailable");
    if (integrationResult.ok) setIntegration({ providerId: integrationResult.data.providerId || null, ingressConfigured: Boolean(integrationResult.data.ingressConfigured), providerVerified: Boolean(integrationResult.data.providerVerified), status: integrationResult.data.status || "not_configured", note: integrationResult.data.note || "", accounts: integrationResult.data.accounts || [] }); else problems.push(integrationResult.data.error || "Integration status unavailable");
    if (mappingResult.ok) setMappings(mappingResult.data.mappings || []); else problems.push(mappingResult.data.error || "Gift mappings unavailable");
    if (eventResult.ok) setEvents(eventResult.data.events || []); else problems.push(eventResult.data.error || "Event history unavailable");
    if (sessionResult.ok) setSessions(sessionResult.data.sessions || []); else problems.push(sessionResult.data.error || "Game sessions unavailable");
    if (profileResult.ok && profileResult.data.profile) { setProfile(profileResult.data.profile); setProfileName(profileResult.data.profile.displayName); setProfileTimezone(profileResult.data.profile.timezone); setProfileLocale(profileResult.data.profile.locale); }
    if (requestResult.ok) setPrivacyRequests(requestResult.data.requests || []);
    if (sessionListResult.ok) setOtherSessions(sessionListResult.data.sessions || []);
    if (problems.length) setWorkspaceError(problems[0]);
    setWorkspaceLoading(false);
  }, [user?.id]);

  useEffect(() => {
    if (user) { void loadWorkspace(user.id); }
    else { setStats(null); setIntegration(null); setMappings([]); setEvents([]); setSessions([]); setProfile(null); setPrivacyRequests([]); setOtherSessions([]); setWorkspaceLoading(false); }
  }, [user, loadWorkspace]);

  const isAdmin = Boolean(user?.roles.includes("admin"));
  const snakeGame = games.find((game) => game.slug === "snake-live");
  const activeSession = sessions.find((session) => session.gameId === snakeGame?.id && ["running", "paused"].includes(session.status)) || null;
  const pageTitle: Record<View, string> = { overview: "Tổng quan", games: "Game Library", game: "Snake LIVE", monitor: "LIVE Monitor", mappings: "Gift Mapping", history: "Lịch sử sự kiện", statistics: "Thống kê", integrations: "Tích hợp", account: "Tài khoản", legal: "Legal Center", security: "Security Center", users: "Quản lý người dùng", roles: "Roles & Permission", logs: "System Logs" };

  useEffect(() => {
    if (!user || view !== "game") { setLiveFeed([]); return; }
    let active = true;
    let cursor = new Date(Date.now() - 8_000).toISOString();
    const poll = async () => {
      const result = await fetchData<{ events?: StudioEvent[] }>(`/api/events?since=${encodeURIComponent(cursor)}`);
      if (!active || !result.ok || !result.data.events?.length) return;
      const fresh = result.data.events;
      const newest = fresh.reduce((latest, event) => Math.max(latest, new Date(event.createdAt).getTime()), 0);
      if (newest > 0) cursor = new Date(newest).toISOString();
      setLiveFeed((current) => [...fresh, ...current].slice(0, 120));
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 5_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user, view]);

  const navigate = (next: View) => { setView(next); setMobileNavOpen(false); if (next === "games") setActiveGame("snake-live"); };
  const handleAuthenticated = async (candidate: { id: string; email: string; displayName: string; roles?: string[] }) => {
    const response = await fetchData<{ user?: AuthUser }>("/api/auth/me");
    setUser(response.data.user || { ...candidate, roles: candidate.roles || [] });
    notify("Đăng nhập thành công. Workspace đang được tải.", "success");
  };
  const signOut = async () => {
    try { await fetch("/api/auth/logout", { method: "POST" }); setUser(null); setView("overview"); notify("Đã đăng xuất và thu hồi phiên hiện tại.", "success"); }
    catch { notify("Không thể đăng xuất. Vui lòng thử lại.", "error"); }
  };

  const refreshWorkspace = () => { if (user) void loadWorkspace(user.id); };

  const addMapping = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) { setAuthOpen(true); return; }
    if (!snakeGame) { notify("Snake LIVE catalog is not available.", "error"); return; }
    if (!mappingProvider.trim()) { notify("Nhập đúng Provider ID do Admin cấu hình trước khi tạo mapping.", "error"); return; }
    setMappingSaving(true);
    const action = mappingAction === "bonus" ? { type: "bonus", amount: mappingAmount } : { type: mappingAction };
    try {
      const response = await fetch("/api/gift-mappings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: snakeGame.id, provider: mappingProvider, giftKey: mappingGift, action }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Mapping could not be saved.");
      setMappingGift(""); notify("Gift mapping saved. It will only execute for verified provider events.", "success"); refreshWorkspace();
    } catch (error) { notify(error instanceof Error ? error.message : "Mapping could not be saved.", "error"); }
    finally { setMappingSaving(false); }
  };

  const toggleMapping = async (mapping: Mapping) => {
    try { const response = await fetch("/api/gift-mappings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: mapping.id, enabled: !mapping.enabled }) }); if (!response.ok) throw new Error("Mapping could not be updated."); refreshWorkspace(); }
    catch (error) { notify(error instanceof Error ? error.message : "Mapping could not be updated.", "error"); }
  };
  const deleteMapping = async (mapping: Mapping) => {
    if (!window.confirm(`Remove mapping for “${mapping.giftKey}”?`)) return;
    try { const response = await fetch(`/api/gift-mappings?id=${mapping.id}`, { method: "DELETE" }); if (!response.ok) throw new Error("Mapping could not be removed."); notify("Mapping removed.", "success"); refreshWorkspace(); }
    catch (error) { notify(error instanceof Error ? error.message : "Mapping could not be removed.", "error"); }
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setProfileSaving(true);
    try {
      const response = await fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ displayName: profileName, timezone: profileTimezone, locale: profileLocale }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Profile could not be saved.");
      notify("Hồ sơ đã được lưu.", "success"); refreshWorkspace();
    } catch (error) { notify(error instanceof Error ? error.message : "Profile could not be saved.", "error"); }
    finally { setProfileSaving(false); }
  };
  const revokeOtherSessions = async () => {
    if (!window.confirm("Đăng xuất tất cả phiên khác? Phiên hiện tại vẫn được giữ.")) return;
    setSessionsLoading(true);
    try { const response = await fetch("/api/auth/sessions", { method: "POST" }); if (!response.ok) throw new Error("Sessions could not be revoked."); notify("Các phiên khác đã bị thu hồi.", "success"); refreshWorkspace(); }
    catch (error) { notify(error instanceof Error ? error.message : "Sessions could not be revoked.", "error"); }
    finally { setSessionsLoading(false); }
  };
  const createPrivacyRequest = async () => {
    if (!window.confirm("Gửi yêu cầu xóa tài khoản? Đây là yêu cầu cần Admin xác minh/xử lý, không xóa dữ liệu ngay lập tức.")) return;
    setPrivacyRequesting(true);
    try { const response = await fetch("/api/privacy-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestType: "deletion", notes: "User requested account deletion from Account Settings." }) }); const result = await response.json().catch(() => ({})) as { error?: string }; if (!response.ok) throw new Error(result.error || "Request could not be created."); notify("Yêu cầu đã được ghi nhận để Admin rà soát.", "success"); refreshWorkspace(); }
    catch (error) { notify(error instanceof Error ? error.message : "Request could not be created.", "error"); }
    finally { setPrivacyRequesting(false); }
  };

  const signIn = (mode: "login" | "register") => { setAuthMode(mode); setAuthOpen(true); };
  const renderNavGroup = (label: string, items: ActiveNav[]) => <div className="nav-group" key={label}><p className="nav-group-label">{label}</p>{items.map((item) => { const Icon = item.icon; const selected = view === item.key || (view === "game" && item.key === "games"); return <button key={item.key} className={`nav-item ${selected ? "nav-item-active" : ""}`} onClick={() => navigate(item.key)}><Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{selected && <span className="nav-current-mark" />}</button>; })}</div>;

  return (
    <main className="studio-root" data-theme={theme}>
      {mobileNavOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`studio-sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
        <Link href="/" className="studio-logo" aria-label="LIVE TIKTOK GAME STUDIO home"><span className="brand-symbol"><i /><i /><i /></span><span className="brand-wordmark"><b>LIVE TIKTOK</b><small>GAME STUDIO</small></span></Link>
        <div className="workspace-picker"><span className="workspace-avatar">{user ? user.displayName.slice(0, 1).toUpperCase() : "L"}</span><span className="workspace-label"><b>{user ? user.displayName : "Creator workspace"}</b><small>{user ? "Personal studio" : "Guest · local play"}</small></span><ChevronDown size={14} /></div>
        <nav className="studio-navigation" aria-label="Main navigation">{renderNavGroup("WORKSPACE", workspaceNav)}{renderNavGroup("PREFERENCES", platformNav)}{isAdmin && renderNavGroup("ADMINISTRATION", adminNav)}</nav>
        <div className="sidebar-bottom"><div className="provider-status-card"><div className="provider-status-top"><span className="status-dot status-offline" />{integration?.ingressConfigured ? "Adapter configured" : "Provider not connected"}</div><p>{integration?.ingressConfigured ? "LIVE event source still needs end-to-end verification." : "Connect a legitimately supported event source to enable LIVE data."}</p><button onClick={() => navigate("integrations")}>View integration status <ArrowUpRight size={13} /></button></div><Link className="sidebar-help" href="/privacy"><CircleHelp size={15} /><span>Help & privacy</span><ExternalLink size={12} /></Link><div className="sidebar-build"><span className="online-pip" /> Preview environment <span>·</span> Node / PostgreSQL</div></div>
      </aside>

      <div className="studio-main">
        <header className="studio-topbar">
          <button className="mobile-menu-button icon-button" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={19} /></button>
          <div className="topbar-heading"><div className="breadcrumb"><span>STUDIO</span><ChevronRight size={12} /><span>{pageTitle[view]?.toUpperCase()}</span></div><h1>{pageTitle[view]}</h1></div>
          <div className="topbar-actions"><button className="top-provider-pill" onClick={() => navigate("integrations")}><span className={`status-dot ${integration?.ingressConfigured ? "status-configured" : "status-offline"}`} />{integration?.ingressConfigured ? "Provider · unverified" : "Provider setup required"}</button><button className="top-icon-button" onClick={() => navigate("games")} aria-label="Open game library"><Search size={18} /></button><button className="top-icon-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button><button className="top-icon-button notification-button" onClick={() => navigate("monitor")} aria-label="Open LIVE monitor"><Bell size={17} /><i /></button><span className="topbar-divider" />{user ? <div className="user-menu"><button className="user-menu-button" onClick={() => navigate("account")}><span className="user-avatar">{user.displayName.slice(0, 1).toUpperCase()}</span><span className="user-menu-name"><b>{user.displayName}</b><small>{isAdmin ? "Administrator" : "Creator account"}</small></span><ChevronDown size={13} /></button><button className="top-icon-button logout-icon" onClick={() => void signOut()} aria-label="Sign out"><LogOut size={17} /></button></div> : <div className="top-auth-actions"><button className="button button-quiet button-small" onClick={() => signIn("login")}>Sign in</button><button className="button button-primary button-small" onClick={() => signIn("register")}>Create account</button></div>}</div>
        </header>

        <div className="studio-content">
          {workspaceError && user && <div className="workspace-warning" role="status"><ShieldAlert size={15} /><span>{workspaceError}</span><button onClick={refreshWorkspace}><RefreshCw size={14} /> Retry</button></div>}
          {view === "overview" && <OverviewView user={user} stats={stats} integration={integration} games={games} events={events} loadingCatalog={loadingCatalog} workspaceLoading={workspaceLoading} onNavigate={navigate} onStartGame={() => { setActiveGame("snake-live"); setView("game"); }} onSignIn={() => signIn("login")} />}
          {view === "games" && <GamesView games={games} loading={loadingCatalog} onPlay={(slug) => { setActiveGame(slug); setView(slug === "snake-live" ? "game" : "games"); }} onToast={notify} />}
          {view === "game" && <div className="game-screen"><button className="back-link-button" onClick={() => navigate("games")}><ArrowDownRight size={15} /> Back to Game Library</button>{activeGame === "snake-live" ? <SnakeArena key="snake-live" gameId={snakeGame?.id ?? null} authenticated={Boolean(user)} incomingEvents={liveFeed.map((event) => ({ id: event.id, details: event.details }))} restoredSession={activeSession ? { id: activeSession.id, settings: activeSession.settings, status: activeSession.status } : null} onToast={notify} /> : <EmptyState icon={Gamepad2} title="Game module not available" description="This game is on the roadmap. Snake LIVE is the only playable game module in this build." action={() => navigate("games")} actionLabel="Browse games" />}</div>}
          {view === "monitor" && <MonitorView user={user} integration={integration} sessions={sessions} onSignIn={() => signIn("login")} onNavigate={navigate} />}
          {view === "mappings" && <MappingsView user={user} mappings={mappings} games={games} integration={integration} provider={mappingProvider} setProvider={setMappingProvider} gift={mappingGift} setGift={setMappingGift} action={mappingAction} setAction={setMappingAction} amount={mappingAmount} setAmount={setMappingAmount} saving={mappingSaving} onSubmit={addMapping} onToggle={toggleMapping} onDelete={deleteMapping} onSignIn={() => signIn("login")} />}
          {view === "history" && <HistoryView user={user} events={events} loading={workspaceLoading} onSignIn={() => signIn("login")} onRefresh={refreshWorkspace} />}
          {view === "statistics" && <StatisticsView user={user} stats={stats} events={events} sessions={sessions} onSignIn={() => signIn("login")} />}
          {view === "integrations" && <IntegrationsView user={user} integration={integration} onSignIn={() => signIn("login")} />}
          {view === "account" && <AccountView user={user} profile={profile} profileName={profileName} setProfileName={setProfileName} profileTimezone={profileTimezone} setProfileTimezone={setProfileTimezone} profileLocale={profileLocale} setProfileLocale={setProfileLocale} onSaveProfile={saveProfile} profileSaving={profileSaving} sessions={otherSessions} onRevokeSessions={revokeOtherSessions} sessionsLoading={sessionsLoading} privacyRequests={privacyRequests} onDeleteRequest={createPrivacyRequest} privacyRequesting={privacyRequesting} onCookieSettings={() => setCookieSettingsOpen(true)} onSignIn={() => signIn("login")} onToast={notify} />}
          {view === "legal" && isAdmin && <GovernancePanel section="legal" />}
          {view === "security" && isAdmin && <GovernancePanel section="security" />}
          {view === "users" && isAdmin && user && <AdminUsersPanel currentUserId={user.id} />}
          {view === "roles" && isAdmin && <RolePermissionsPanel />}
          {view === "logs" && isAdmin && <AdminLogsPanel />}
          {(view === "legal" || view === "security" || view === "users" || view === "roles" || view === "logs") && !isAdmin && <RestrictedView onSignIn={() => signIn("login")} />}
        </div>
        <footer className="studio-footer"><span>LIVE TIKTOK GAME STUDIO <small>· Preview build</small></span><div><Link href="/privacy">Bảo mật</Link><Link href="/terms">Điều khoản</Link><Link href="/cookies">Cookie</Link><Link href="/refunds">Hoàn tiền</Link><button onClick={() => setCookieSettingsOpen(true)}>Cookie settings</button><button onClick={() => navigate("security")}>Security review</button></div><span className="footer-system"><Database size={12} /> PostgreSQL connected at runtime</span></footer>
      </div>

      <AuthDialog open={authOpen} initialMode={authMode} googleEnabled={googleEnabled} onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} />
      <CookieConsent forceOpen={cookieSettingsOpen} onClose={() => setCookieSettingsOpen(false)} />
      {toast && <div className={`studio-toast toast-${toast.kind}`} role="status"><span className="toast-symbol">{toast.kind === "success" ? <Check size={16} /> : toast.kind === "error" ? <X size={16} /> : <Activity size={16} />}</span><span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss message"><X size={14} /></button></div>}
    </main>
  );
}

function OverviewView({ user, stats, integration, games, events, loadingCatalog, workspaceLoading, onNavigate, onStartGame, onSignIn }: { user: AuthUser | null; stats: DashboardStats | null; integration: IntegrationStatus | null; games: Game[]; events: StudioEvent[]; loadingCatalog: boolean; workspaceLoading: boolean; onNavigate: (view: View) => void; onStartGame: () => void; onSignIn: () => void }) {
  const latestEvents = events.slice(0, 4);
  const playable = games.find((game) => game.slug === "snake-live");
  return <div className="dashboard-view">
    <section className="dashboard-hero">
      <div className="hero-copy"><div className="hero-eyebrow"><span className="hero-eyebrow-icon"><Sparkles size={13} /></span> CREATOR CONTROL ROOM <span className="hero-version">V1.0</span></div><h2>Make every audience moment <span>play.</span></h2><p>Turn verified LIVE interactions into game moments. Connect only a supported provider, map an event and run Snake LIVE.</p><div className="hero-actions"><button className="button button-primary" onClick={onStartGame}><Gamepad2 size={16} /> Launch Snake LIVE <ArrowRight size={15} /></button><button className="button hero-secondary" onClick={() => onNavigate("monitor")}>Check event source <ArrowUpRight size={15} /></button></div><div className="hero-footnote"><ShieldCheck size={14} /><span>OAuth sign-in does not grant access to TikTok LIVE gifts.</span></div></div>
      <div className="event-pipeline-art" aria-label="Event pipeline is not connected"><div className="pipeline-orbit orbit-one" /><div className="pipeline-orbit orbit-two" /><div className="pipeline-core"><span className="core-ring"><Zap size={22} /></span><small>EVENT BUS</small><b>Awaiting source</b></div><div className="pipeline-node node-top"><span className="node-icon"><Radio size={15} /></span><div><b>Provider</b><small>{integration?.ingressConfigured ? "configured / unverified" : "not connected"}</small></div><span className="node-state" /></div><div className="pipeline-node node-bottom"><span className="node-icon node-game"><Gamepad2 size={15} /></span><div><b>Snake LIVE</b><small>{playable?.status === "active" ? "engine available" : "loading game"}</small></div><span className="node-state state-ready" /></div><span className="pipeline-path path-left" /><span className="pipeline-path path-right" /></div>
    </section>

    <div className="metrics-row"><MetricCard icon={Radio} tone="mint" label="Active game sessions" value={user ? (stats?.activeSessions ?? "—") : "—"} detail={user ? "Saved workspace sessions" : "Sign in to see account data"} action={!user ? onSignIn : undefined} /><MetricCard icon={Activity} tone="violet" label="Events received today" value={user ? (stats?.eventsToday ?? "—") : "—"} detail={user ? "Verified events only" : "No sample data shown"} action={!user ? onSignIn : undefined} /><MetricCard icon={Gift} tone="orange" label="Gift mappings" value={user ? (stats?.giftMappings ?? "—") : "—"} detail={user ? "Your saved mappings" : "Create a personal mapping"} action={!user ? onSignIn : () => onNavigate("mappings")} /><MetricCard icon={ShieldCheck} tone="blue" label="Provider status" value={integration?.ingressConfigured ? "Unverified" : "Not connected"} detail="No TikTok event source is claimed" action={() => onNavigate("integrations")} /></div>

    <div className="overview-grid"><section className="panel quickstart-panel"><div className="section-heading"><div><p className="eyebrow">GET STARTED</p><h3>Your studio setup</h3></div><button className="text-action" onClick={() => onNavigate("integrations")}>Setup guide <ArrowRight size={14} /></button></div><div className="setup-steps"><div className={`setup-step ${user ? "step-done" : ""}`}><span className="step-index">{user ? <Check size={13} /> : "01"}</span><div><b>{user ? "Account ready" : "Create your account"}</b><small>{user ? "Email verified session" : "Email verification is required"}</small></div><button onClick={user ? () => onNavigate("account") : onSignIn} aria-label={user ? "Open account settings" : "Create an account"}><ArrowUpRight size={15} /></button></div><div className="setup-step step-done"><span className="step-index"><Check size={13} /></span><div><b>Explore a playable game</b><small>Snake LIVE canvas engine is available</small></div><button onClick={onStartGame} aria-label="Launch Snake LIVE"><ArrowUpRight size={15} /></button></div><div className="setup-step"><span className="step-index">03</span><div><b>Configure a supported event provider</b><small>No LIVE provider is configured by default</small></div><button onClick={() => onNavigate("integrations")} aria-label="Open integrations"><ArrowUpRight size={15} /></button></div><div className="setup-step"><span className="step-index">04</span><div><b>Map events to your game</b><small>Mappings run only for authenticated provider events</small></div><button onClick={() => onNavigate("mappings")} aria-label="Open gift mappings"><ArrowUpRight size={15} /></button></div></div></section>
      <section className="panel activity-panel"><div className="section-heading"><div><p className="eyebrow">EVENT BUS</p><h3>Recent activity</h3></div><button className="text-action" onClick={() => onNavigate("history")}>View history <ArrowRight size={14} /></button></div>{workspaceLoading && user ? <div className="loading-rows"><span /><span /><span /></div> : latestEvents.length ? <div className="activity-list">{latestEvents.map((event) => <div className="activity-row" key={event.id}><span className={`activity-icon activity-${event.kind}`}><Activity size={15} /></span><div><b>{event.message}</b><small>{event.source} · {event.kind}</small></div><time>{formatTime(event.createdAt)}</time></div>)}</div> : <EmptyState icon={Activity} title={user ? "No events recorded" : "Your event history starts here"} description={user ? "Events appear only after a supported provider sends verified data." : "Sign in to see your real event history. No placeholder events are shown."} action={user ? () => onNavigate("integrations") : onSignIn} actionLabel={user ? "Review provider" : "Sign in"} />}</section>
    </div>

    <section className="panel game-shelf"><div className="section-heading"><div><p className="eyebrow">GAME LIBRARY</p><h3>Ready for the next round?</h3></div><button className="text-action" onClick={() => onNavigate("games")}>All games <ArrowRight size={14} /></button></div>{loadingCatalog ? <div className="loading-rows"><span /><span /></div> : <div className="game-shelf-grid">{games.slice(0, 4).map((game, index) => <button className={`shelf-game-card shelf-${index}`} key={game.id} onClick={game.status === "active" ? onStartGame : () => onNavigate("games")}><span className="game-mini-visual"><Gamepad2 size={20} /></span><span className="shelf-game-meta"><b>{game.name}</b><small>{game.status === "active" ? "PLAYABLE NOW" : "IN DEVELOPMENT"}</small></span><span className={`game-badge ${game.status === "active" ? "badge-ready" : "badge-planned"}`}>{game.status === "active" ? "Ready" : "Roadmap"}</span><ArrowUpRight size={15} className="shelf-arrow" /></button>)}</div>}</section>
    <div className="dashboard-footnote"><span><LockKeyhole size={13} /> Secure by default</span><span>Optional tracking scripts are not loaded</span><button onClick={() => onNavigate("security")}>Security & legal review <ArrowRight size={13} /></button></div>
  </div>;
}

function GamesView({ games, loading, onPlay, onToast }: { games: Game[]; loading: boolean; onPlay: (slug: string) => void; onToast: (message: string, kind?: "success" | "error" | "info") => void }) {
  const [selected, setSelected] = useState<Game | null>(null);
  return <section className="library-view"><div className="library-hero panel"><div><p className="eyebrow">THE GAME FLOOR</p><h2>Pick your arena.</h2><p>Each game is a separate module. Only games marked playable contain a working engine in this build.</p></div><div className="library-count"><span>{loading ? "—" : games.length.toString().padStart(2, "0")}</span><small>CATALOG ENTRIES</small></div></div>{loading ? <div className="loading-panel panel"><LoaderCircle className="spin" /> Loading game library…</div> : games.length === 0 ? <EmptyState icon={Gamepad2} title="Game catalog unavailable" description="Retry in a moment. No placeholder games have been created." /> : <div className="library-grid">{games.map((game, index) => <article className={`library-card panel library-card-${index}`} key={game.id}><div className="library-card-top"><span className="library-art"><Gamepad2 size={25} /></span><span className={`game-badge ${game.status === "active" ? "badge-ready" : "badge-planned"}`}>{game.status === "active" ? "Playable" : "Planned"}</span></div><p className="eyebrow">{game.category.toUpperCase()} · MODULE {String(index + 1).padStart(2, "0")}</p><h3>{game.name}</h3><p>{game.description}</p><div className="library-card-foot"><span><span className={`status-dot ${game.status === "active" ? "status-configured" : "status-offline"}`} />{game.status === "active" ? "Engine available" : "Gameplay not implemented"}</span>{game.status === "active" ? <button className="button button-primary button-small" onClick={() => onPlay(game.slug)}>Play now <ArrowRight size={14} /></button> : <button className="button button-quiet button-small" onClick={() => { setSelected(game); onToast(`${game.name} is on the roadmap; it is not playable in this build.`, "info"); }}>View status <ArrowUpRight size={14} /></button>}</div></article>)}</div>}{selected && <p className="library-selected-note" role="status">{selected.name}: {selected.description}</p>}</section>;
}

function MonitorView({ user, integration, sessions, onSignIn, onNavigate }: { user: AuthUser | null; integration: IntegrationStatus | null; sessions: GameSession[]; onSignIn: () => void; onNavigate: (view: View) => void }) {
  const liveSessionCount = sessions.filter((session) => ["running", "paused"].includes(session.status)).length;
  return <section className="monitor-view"><div className="monitor-banner panel"><div className="monitor-banner-icon"><Radio size={23} /></div><div><p className="eyebrow">LIVE OPERATIONS</p><h2>Monitor the signal, not a simulation.</h2><p>Viewer counts, comments and gifts are shown only when a configured provider supplies them. This build does not fabricate LIVE metrics.</p></div><span className={`monitor-state ${integration?.ingressConfigured ? "monitor-pending" : "monitor-offline"}`}><span className="status-dot" />{integration?.ingressConfigured ? "UNVERIFIED" : "NO PROVIDER"}</span></div><div className="monitor-metrics"><div className="panel monitor-metric"><span className="metric-icon"><Radio size={17} /></span><small>LIVE connection</small><b>{user ? (integration?.ingressConfigured ? "Configured · unverified" : "Not connected") : "Sign in to inspect"}</b></div><div className="panel monitor-metric"><span className="metric-icon"><Users size={17} /></span><small>Viewers</small><b>Not supplied</b><em>Provider capability unavailable</em></div><div className="panel monitor-metric"><span className="metric-icon"><Gift size={17} /></span><small>Gift events</small><b>{user ? (statsValue(integration) ? "Awaiting verified data" : "No event source") : "Not available"}</b><em>No live gift claim in this build</em></div><div className="panel monitor-metric"><span className="metric-icon"><Gamepad2 size={17} /></span><small>Active game sessions</small><b>{user ? liveSessionCount : "—"}</b><em>Browser game sessions, not stream status</em></div></div><div className="monitor-grid"><section className="panel monitor-feed"><div className="section-heading"><div><p className="eyebrow">CONNECTION TIMELINE</p><h3>Provider health</h3></div><span className="monitor-timestamp">{integration?.ingressConfigured ? "Configuration present" : "Waiting for setup"}</span></div><div className="connection-steps"><div className="connection-step"><span className="connection-step-icon"><Settings2 size={15} /></span><div><b>Provider credentials and contract</b><small>{integration?.ingressConfigured ? "Environment values exist; provider identity still needs verification." : "No provider credentials configured."}</small></div><span className="connection-step-status">{integration?.ingressConfigured ? "REVIEW" : "PENDING"}</span></div><div className="connection-step"><span className="connection-step-icon"><ShieldCheck size={15} /></span><div><b>Signed event receiver</b><small>Generic HMAC webhook adapter; not a direct TikTok SDK integration.</small></div><span className="connection-step-status">{integration?.ingressConfigured ? "CONFIGURED" : "DISABLED"}</span></div><div className="connection-step"><span className="connection-step-icon"><Zap size={15} /></span><div><b>Event → Gift Mapping → Game</b><small>Gift events are deduplicated and mapped only when a game session is linked to a connected account.</small></div><span className="connection-step-status">READY TO VERIFY</span></div></div></section><section className="panel monitor-note"><span className="monitor-note-icon"><ShieldAlert size={18} /></span><p className="eyebrow">INTEGRATION LIMIT</p><h3>OAuth is not a LIVE event permission.</h3><p>Google OAuth only authenticates this web account. It does not connect TikTok or grant access to LIVE gifts. The operator must integrate an authorized provider and verify its event contract.</p><button className="button button-outline button-small" onClick={() => onNavigate("integrations")}>View integration setup <ArrowRight size={14} /></button></section></div>{!user && <div className="sign-in-required panel"><LockKeyhole size={17} /><span>Sign in to view your sessions and account-specific event history.</span><button className="button button-primary button-small" onClick={onSignIn}>Sign in</button></div>}</section>;
}
function statsValue(integration: IntegrationStatus | null) { return integration?.ingressConfigured; }

function MappingsView({ user, mappings, games, integration, provider, setProvider, gift, setGift, action, setAction, amount, setAmount, saving, onSubmit, onToggle, onDelete, onSignIn }: { user: AuthUser | null; mappings: Mapping[]; games: Game[]; integration: IntegrationStatus | null; provider: string; setProvider: (value: string) => void; gift: string; setGift: (value: string) => void; action: string; setAction: (value: string) => void; amount: number; setAmount: (value: number) => void; saving: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onToggle: (mapping: Mapping) => void; onDelete: (mapping: Mapping) => void; onSignIn: () => void }) {
  return <section className="mapping-view"><div className="mapping-hero panel"><div><p className="eyebrow">EVENT → GAME</p><h2>Every gift gets a move.</h2><p>Create your own event rules. A mapping stays dormant until a signed provider event reaches a linked, active game session.</p></div><div className="mapping-flow"><span>LIVE EVENT</span><ArrowRight size={15} /><span>RULE</span><ArrowRight size={15} /><span>GAME ACTION</span></div></div><div className="mapping-layout"><div className="panel mapping-builder"><div className="section-heading"><div><p className="eyebrow">RULE BUILDER</p><h3>Create a mapping</h3></div><span className="mapping-builder-icon"><Gift size={17} /></span></div>{!user ? <EmptyState icon={LockKeyhole} title="Sign in to manage mappings" description="Mappings belong to your account and are not shared with other creators." action={onSignIn} actionLabel="Sign in" /> : <form className="mapping-form" onSubmit={onSubmit}><label>Provider ID <input value={provider} onChange={(event) => setProvider(event.target.value)} maxLength={60} placeholder={integration?.providerId || "Configured provider ID"} required /><small>Must exactly match the provider ID configured by Admin.</small></label><label>Game <select value={games.find((game) => game.slug === "snake-live")?.id || ""} disabled required><option value={games.find((game) => game.slug === "snake-live")?.id || ""}>Snake LIVE · playable</option></select></label><label>Gift name / event key<input value={gift} onChange={(event) => setGift(event.target.value)} maxLength={120} placeholder="e.g. Rose (provider event name)" required /></label><label>Game action<select value={action} onChange={(event) => setAction(event.target.value)}><option value="spawn_food">Spawn food</option><option value="bonus">Bonus points</option><option value="win">Win the round</option><option value="lose">End the run</option></select></label>{action === "bonus" && <label>Bonus amount<input type="number" min={1} max={100} value={amount} onChange={(event) => setAmount(Number(event.target.value))} /></label>}<div className="mapping-warning"><ShieldAlert size={16} /><span>{integration?.providerId ? `Provider “${integration.providerId}” is configured but not yet verified.` : "No provider is configured. Creating a mapping does not imply LIVE events are being received."}</span></div><button className="button button-primary" type="submit" disabled={saving || !games.some((game) => game.slug === "snake-live")}>{saving ? <LoaderCircle size={15} className="spin" /> : <Zap size={15} />} Save mapping</button></form>}</div><div className="panel mapping-list-panel"><div className="section-heading"><div><p className="eyebrow">YOUR RULES</p><h3>Saved mappings</h3></div><span className="mapping-count">{user ? mappings.length : "—"} rules</span></div>{!user ? <EmptyState icon={LockKeyhole} title="Account required" description="Sign in to see your saved mapping rules." action={onSignIn} actionLabel="Sign in" /> : mappings.length === 0 ? <EmptyState icon={Gift} title="No mappings yet" description="Create a rule on the left. Nothing is prefilled or automatically marked active." /> : <div className="mapping-list">{mappings.map((mapping) => <article className="mapping-row" key={mapping.id}><span className="mapping-gift-icon"><Gift size={17} /></span><div className="mapping-row-main"><b>{mapping.giftKey}</b><small>{mapping.provider} · {mapping.gameName}</small></div><span className="mapping-arrow"><ArrowRight size={14} /></span><span className="mapping-action-tag">{actionLabel(mapping.action)}</span><button className={`mapping-enabled ${mapping.enabled ? "enabled" : ""}`} onClick={() => onToggle(mapping)} aria-label={`${mapping.enabled ? "Disable" : "Enable"} mapping for ${mapping.giftKey}`}><span /></button><button className="mapping-delete" onClick={() => onDelete(mapping)} aria-label={`Delete mapping for ${mapping.giftKey}`}><X size={15} /></button></article>)}</div>}</div></div><div className="mapping-policy-note"><ShieldCheck size={14} /><span>Mappings are scoped to your account, game and provider. The backend verifies provider HMAC signature and de-duplicates provider event IDs before processing.</span></div></section>;
}
function actionLabel(value: unknown) { if (!value || typeof value !== "object" || !("type" in value)) return "Unknown action"; const action = value as { type: string; amount?: number }; return action.type === "bonus" ? `+${action.amount || 3} bonus` : ({ spawn_food: "Spawn food", win: "Win round", lose: "End run" }[action.type] || action.type); }

function HistoryView({ user, events, loading, onSignIn, onRefresh }: { user: AuthUser | null; events: StudioEvent[]; loading: boolean; onSignIn: () => void; onRefresh: () => void }) {
  const [filter, setFilter] = useState("all");
  const filtered = filter === "all" ? events : events.filter((event) => event.kind === filter);
  const kinds = [...new Set(events.map((event) => event.kind))];
  return <section className="history-view"><div className="section-heading page-section-heading"><div><p className="eyebrow">EVENT TRACE</p><h2>Event history</h2><p>Provider events are stored with deduplication status and game mapping result.</p></div>{user && <button className="button button-outline" onClick={onRefresh}><RefreshCw size={15} /> Refresh</button>}</div>{!user ? <div className="panel"><EmptyState icon={LockKeyhole} title="Sign in to view event history" description="Your events are private to your account. No sample events are displayed." action={onSignIn} actionLabel="Sign in" /></div> : <><div className="history-toolbar panel"><span>{events.length} records loaded · up to 100 most recent</span><label>Filter by type<select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All event types</option>{kinds.map((kind) => <option key={kind}>{kind}</option>)}</select></label></div>{loading ? <div className="loading-panel panel"><LoaderCircle className="spin" /> Loading event history…</div> : filtered.length === 0 ? <div className="panel"><EmptyState icon={History} title={events.length ? "No events match this filter" : "Event history is empty"} description={events.length ? "Choose another event type." : "A supported provider must send verified events before this list can show records."} /></div> : <div className="history-table panel"><div className="history-table-head"><span>EVENT</span><span>PROVIDER</span><span>RESULT</span><span>RECEIVED</span></div>{filtered.map((event) => <div className="history-table-row" key={event.id}><div className="history-event-cell"><span className={`event-kind-icon event-${event.kind}`}><Activity size={15} /></span><div><b>{event.message}</b><small>{event.kind} · {event.id.slice(0, 8)}</small></div></div><span className="history-source">{event.source}</span><span className={`event-severity severity-${event.severity}`}>{event.severity}</span><time>{formatTime(event.createdAt)}</time></div>)}</div>}</>}</section>;
}

function StatisticsView({ user, stats, events, sessions, onSignIn }: { user: AuthUser | null; stats: DashboardStats | null; events: StudioEvent[]; sessions: GameSession[]; onSignIn: () => void }) {
  if (!user) return <div className="panel"><EmptyState icon={BarChart3} title="Sign in to view statistics" description="Statistics are calculated from your stored game sessions and event history; no sample metrics are shown." action={onSignIn} actionLabel="Sign in" /></div>;
  const counts = useMemo(() => events.reduce<Record<string, number>>((result, event) => { result[event.kind] = (result[event.kind] || 0) + 1; return result; }, {}), [events]);
  return <section className="statistics-view"><div className="section-heading page-section-heading"><div><p className="eyebrow">YOUR NUMBERS, NOT PLACEHOLDERS</p><h2>Workspace statistics</h2><p>Current account snapshot. Historical aggregation becomes richer as verified provider events arrive.</p></div></div><div className="metrics-row"><MetricCard icon={Activity} tone="violet" label="Events today" value={stats?.eventsToday ?? "—"} detail="From stored event log" /><MetricCard icon={Gift} tone="orange" label="Gift mappings" value={stats?.giftMappings ?? "—"} detail="Saved to PostgreSQL" /><MetricCard icon={Gamepad2} tone="mint" label="Active sessions" value={stats?.activeSessions ?? "—"} detail="Game runtime sessions" /><MetricCard icon={History} tone="blue" label="Loaded events" value={events.length} detail="Most recent 100 records" /></div><div className="statistics-grid"><section className="panel stats-breakdown"><div className="section-heading"><div><p className="eyebrow">EVENT MIX</p><h3>Recorded event types</h3></div><BarChart3 size={19} /></div>{Object.keys(counts).length ? Object.entries(counts).map(([kind, count]) => <div className="breakdown-row" key={kind}><span>{kind}</span><div className="breakdown-track"><i style={{ width: `${Math.max(4, Math.min(100, count / Math.max(1, events.length) * 100))}%` }} /></div><b>{count}</b></div>) : <EmptyState icon={BarChart3} title="No event analytics yet" description="Event types will appear after a verified provider event is received." />}</section><section className="panel stats-sessions"><div className="section-heading"><div><p className="eyebrow">GAME RUNTIME</p><h3>Session history</h3></div><Clock3 size={18} /></div>{sessions.length ? sessions.slice(0, 6).map((session) => <div className="stats-session-row" key={session.id}><span className="session-type-icon"><Gamepad2 size={15} /></span><div><b>{session.gameName}</b><small>{session.status} · {formatTime(session.createdAt)}</small></div><span className={`session-state state-${session.status}`}>{session.status}</span></div>) : <EmptyState icon={Clock3} title="No saved game sessions" description="Start a game while signed in to create a workspace session." />}</section></div><div className="inline-note"><Database size={15} /> Session totals refer to game runtime records, not proof that a stream is LIVE.</div></section>;
}

function IntegrationsView({ user, integration, onSignIn }: { user: AuthUser | null; integration: IntegrationStatus | null; onSignIn: () => void }) {
  return <section className="integrations-view"><div className="section-heading page-section-heading"><div><p className="eyebrow">PROVIDER ADAPTERS</p><h2>Integration center</h2><p>OAuth identity and LIVE event permissions are separate capabilities.</p></div><span className={`integration-state-badge ${integration?.ingressConfigured ? "is-pending" : "is-disabled"}`}><span className="status-dot" />{integration?.ingressConfigured ? "Configured · unverified" : "Not configured"}</span></div>{!user ? <div className="panel"><EmptyState icon={LockKeyhole} title="Sign in to inspect linked accounts" description="Provider status is scoped to the authenticated workspace." action={onSignIn} actionLabel="Sign in" /></div> : <><div className="integration-feature-card panel"><div className="integration-brand-mark"><Radio size={24} /></div><div className="integration-copy"><div className="integration-title-line"><div><p className="eyebrow">EVENT ADAPTER</p><h3>{integration?.providerId || "No provider configured"}</h3></div><span className={`game-badge ${integration?.ingressConfigured ? "badge-planned" : "badge-offline"}`}>{integration?.ingressConfigured ? "Not verified" : "Disabled"}</span></div><p>{integration?.note || "Provider integration is disabled until configured."}</p><div className="integration-details"><div><small>Provider ID</small><b>{integration?.providerId || "—"}</b></div><div><small>Signed webhook</small><b>{integration?.ingressConfigured ? "Endpoint enabled" : "Not configured"}</b></div><div><small>Provider verification</small><b>{integration?.providerVerified ? "Verified" : "Not verified"}</b></div></div></div></div><div className="integration-warning"><ShieldAlert size={17} /><div><b>Important: not a direct TikTok connector</b><p>The available receiver accepts a generic HMAC-signed webhook only. This build has no verified TikTok OAuth/LIVE event adapter. Google login only authenticates this website; it does not authorize gift-reading.</p></div></div><div className="integration-setup-grid"><article className="panel integration-setup-card"><span className="setup-card-number">01</span><h3>Verify the provider contract</h3><p>Use a provider with an authorized event API/SDK and signed webhook contract. Confirm what event types and permissions are actually available.</p></article><article className="panel integration-setup-card"><span className="setup-card-number">02</span><h3>Configure environment secrets</h3><code>LIVE_PROVIDER_ID<br />LIVE_PROVIDER_WEBHOOK_SECRET</code><p>Keep secrets outside the database and source code. Rotate the secret if exposed.</p></article><article className="panel integration-setup-card"><span className="setup-card-number">03</span><h3>Run end-to-end verification</h3><p>Link a provider account through a supported flow, send a signed test event and inspect the event history before enabling production.</p></article></div>{integration?.accounts.length ? <section className="panel linked-accounts"><div className="section-heading"><div><p className="eyebrow">LINKED ACCOUNTS</p><h3>Provider accounts</h3></div></div>{integration.accounts.map((account) => <div className="linked-account-row" key={account.id}><Radio size={17} /><div><b>{account.handle || account.provider}</b><small>{account.provider} · connected at {account.connectedAt ? formatTime(account.connectedAt) : "unknown"}</small></div><span className={`account-state ${account.status === "connected" ? "state-active" : "state-pending"}`}>{account.status}</span></div>)}</section> : <div className="empty-panel integration-empty"><Radio size={22} /><b>No connected LIVE accounts</b><span>No account is linked through a provider integration.</span></div>}</>}</section>;
}

function AccountView({ user, profile, profileName, setProfileName, profileTimezone, setProfileTimezone, profileLocale, setProfileLocale, onSaveProfile, profileSaving, sessions, onRevokeSessions, sessionsLoading, privacyRequests, onDeleteRequest, privacyRequesting, onCookieSettings, onSignIn, onToast }: { user: AuthUser | null; profile: Profile | null; profileName: string; setProfileName: (value: string) => void; profileTimezone: string; setProfileTimezone: (value: string) => void; profileLocale: string; setProfileLocale: (value: string) => void; onSaveProfile: (event: FormEvent<HTMLFormElement>) => void; profileSaving: boolean; sessions: { id: string; current: boolean; userAgent: string | null; createdAt: string; lastSeenAt: string; expiresAt: string }[]; onRevokeSessions: () => void; sessionsLoading: boolean; privacyRequests: PrivacyRequest[]; onDeleteRequest: () => void; privacyRequesting: boolean; onCookieSettings: () => void; onSignIn: () => void; onToast: (message: string, kind?: "success" | "error" | "info") => void }) {
  if (!user) return <div className="panel"><EmptyState icon={UserRound} title="Sign in to manage your account" description="Profile, sessions, privacy requests and cookie choices are account-specific." action={onSignIn} actionLabel="Sign in" /></div>;
  return <section className="account-view"><div className="section-heading page-section-heading"><div><p className="eyebrow">PERSONAL WORKSPACE</p><h2>Account settings</h2><p>Manage your profile, sessions, privacy requests and optional cookie choices.</p></div></div><div className="account-grid"><section className="panel account-card"><div className="account-card-heading"><span className="account-card-icon"><UserRound size={18} /></span><div><h3>Profile details</h3><p>Basic information for your studio account.</p></div></div><form className="account-form" onSubmit={onSaveProfile}><label>Display name<input value={profileName} onChange={(event) => setProfileName(event.target.value)} minLength={2} maxLength={80} required /></label><label>Email address<div className="email-verified-field"><input value={profile?.email || user.email} disabled /><span className={profile?.emailVerified ? "verified-check" : "unverified-check"}>{profile?.emailVerified ? <><Check size={13} /> Verified</> : "Not verified"}</span></div></label><div className="account-form-row"><label>Timezone<input value={profileTimezone} onChange={(event) => setProfileTimezone(event.target.value)} maxLength={80} required /></label><label>Language<select value={profileLocale} onChange={(event) => setProfileLocale(event.target.value)}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></label></div><button className="button button-primary button-small" type="submit" disabled={profileSaving}>{profileSaving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Save profile</button></form></section><section className="panel account-card"><div className="account-card-heading"><span className="account-card-icon"><LockKeyhole size={18} /></span><div><h3>Active sessions</h3><p>Session cookies are HttpOnly and can be revoked from the server.</p></div></div><div className="session-summary"><strong>{sessions.length}</strong><span>active session{sessions.length === 1 ? "" : "s"} · 30-day maximum lifetime</span></div>{sessions.length ? <div className="device-list">{sessions.map((session) => <div className="device-row" key={session.id}><span className={`device-indicator ${session.current ? "device-current" : ""}`} /><div><b>{session.current ? "This session" : "Other device"}</b><small>{session.userAgent?.slice(0, 76) || "Browser details unavailable"}</small><small>Last active {formatTime(session.lastSeenAt)} · expires {formatTime(session.expiresAt)}</small></div>{session.current && <span className="current-label">CURRENT</span>}</div>)}</div> : <div className="empty-inline">No active sessions reported.</div>}<button className="button button-outline button-small session-revoke" onClick={onRevokeSessions} disabled={sessionsLoading || sessions.filter((session) => !session.current).length === 0}>{sessionsLoading ? <LoaderCircle size={14} className="spin" /> : <LogOut size={14} />} Revoke other sessions</button></section><section className="panel account-card privacy-card"><div className="account-card-heading"><span className="account-card-icon"><ShieldCheck size={18} /></span><div><h3>Privacy & data requests</h3><p>Requests are recorded for Admin review; they are not silently treated as completed.</p></div></div><div className="privacy-request-actions"><button className="button button-outline button-small" onClick={async () => { try { const response = await fetch("/api/privacy-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestType: "access", notes: "User requested a copy of account data." }) }); if (!response.ok) throw new Error("Could not submit request."); onToast("Access request recorded for Admin review.", "success"); } catch { onToast("Could not submit privacy request.", "error"); } }}><FileCheck2 size={14} /> Request data access</button><button className="button button-danger button-small" onClick={onDeleteRequest} disabled={privacyRequesting}>{privacyRequesting ? <LoaderCircle size={14} className="spin" /> : <ShieldAlert size={14} />} Request account deletion</button></div>{privacyRequests.length ? <div className="privacy-request-list">{privacyRequests.slice(0, 5).map((request) => <div className="privacy-request-row" key={request.id}><b>{request.requestType.replaceAll("_", " ")}</b><span className="account-state state-pending">{request.status}</span><time>{formatTime(request.createdAt)}</time></div>)}</div> : <div className="empty-inline">No privacy requests have been filed.</div>}</section><section className="panel account-card"><div className="account-card-heading"><span className="account-card-icon"><Globe2 size={18} /></span><div><h3>Cookie preferences</h3><p>Necessary storage stays on. Optional choices can be changed at any time.</p></div></div><div className="cookie-settings-summary"><div><span className="choice-on">Necessary</span><span>Always on</span></div><div><span className="choice-off">Optional</span><span>Choose per category</span></div></div><button className="button button-outline button-small" onClick={onCookieSettings}>Manage cookie consent <Settings2 size={14} /></button><Link className="account-policy-link" href="/cookies">Read cookie policy <ArrowUpRight size={13} /></Link></section></div><div className="account-danger-zone panel"><div><p className="eyebrow">DANGER ZONE</p><h3>Leaving the studio?</h3><p>Submit a deletion request for review. Data removal is not performed automatically because retention and legal obligations need verification.</p></div><button className="button button-danger" onClick={onDeleteRequest} disabled={privacyRequesting}>Request account deletion</button></div></section>;
}

function RestrictedView({ onSignIn }: { onSignIn: () => void }) { return <div className="panel"><EmptyState icon={ShieldAlert} title="Administrator permission required" description="Access is checked by the server. Signing in as a standard user does not grant Admin capabilities." action={onSignIn} actionLabel="Sign in with an administrator account" /></div>; }
