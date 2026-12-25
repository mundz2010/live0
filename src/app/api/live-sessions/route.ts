import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { games, liveAccounts, liveSessions } from "@/db/schema";
import { assertSameOrigin, getCurrentUser, hasPermission, writeAuditLog } from "@/lib/auth";
import { ensureGameCatalog } from "@/lib/catalog";

export const runtime = "nodejs";
const pointSchema = z.object({ x: z.number().int().min(0).max(100), y: z.number().int().min(0).max(100) });
const snakeStateSchema = z.object({
  width: z.number().int().min(4).max(64), height: z.number().int().min(4).max(40), snake: z.array(pointSchema).min(1).max(256),
  direction: z.object({ x: z.number().int().min(-1).max(1), y: z.number().int().min(-1).max(1) }), food: pointSchema,
  score: z.number().int().min(0).max(1_000_000), status: z.enum(["idle", "running", "paused", "stopped", "game_over", "victory"]),
  speed: z.number().int().min(3).max(15), growthQueue: z.number().int().min(0).max(10_000), lastEventId: z.string().optional(),
}).strict();

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    const rows = await db.select({ id: liveSessions.id, gameId: liveSessions.gameId, gameName: games.name, status: liveSessions.status, settings: liveSessions.settings, startedAt: liveSessions.startedAt, endedAt: liveSessions.endedAt, createdAt: liveSessions.createdAt })
      .from(liveSessions).innerJoin(games, eq(liveSessions.gameId, games.id)).where(eq(liveSessions.userId, user.id)).orderBy(desc(liveSessions.createdAt)).limit(30);
    return Response.json({ sessions: rows });
  } catch {
    return Response.json({ error: "Game sessions could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "games:play"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({ gameId: z.string().uuid(), liveAccountId: z.string().uuid().optional() }).safeParse(body);
  if (!parsed.success) return Response.json({ error: "Choose a valid game." }, { status: 400 });
  try {
    await ensureGameCatalog();
    const [game] = await db.select({ id: games.id, status: games.status }).from(games).where(eq(games.id, parsed.data.gameId)).limit(1);
    if (!game || game.status !== "active") return Response.json({ error: "This game is not currently playable." }, { status: 400 });
    let accountId: string | null = null;
    if (parsed.data.liveAccountId) {
      const [account] = await db.select({ id: liveAccounts.id }).from(liveAccounts).where(and(eq(liveAccounts.id, parsed.data.liveAccountId), eq(liveAccounts.userId, user.id), eq(liveAccounts.status, "connected"))).limit(1);
      if (!account) return Response.json({ error: "Connected provider account not found." }, { status: 400 });
      accountId = account.id;
    }
    const [active] = await db.select({ id: liveSessions.id, status: liveSessions.status }).from(liveSessions)
      .where(and(eq(liveSessions.userId, user.id), eq(liveSessions.gameId, game.id), inArray(liveSessions.status, ["running", "paused"]))).limit(1);
    if (active) return Response.json({ sessionId: active.id, status: active.status, alreadyRunning: true });
    const [session] = await db.insert(liveSessions).values({ userId: user.id, gameId: game.id, liveAccountId: accountId, status: "running", startedAt: new Date(), settings: {} })
      .returning({ id: liveSessions.id, status: liveSessions.status, startedAt: liveSessions.startedAt });
    await writeAuditLog({ actorUserId: user.id, action: "game_session.start", targetType: "live_session", targetId: session.id });
    return Response.json({ sessionId: session.id, status: session.status, startedAt: session.startedAt }, { status: 201 });
  } catch {
    return Response.json({ error: "Game session could not be started." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "games:play"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({ id: z.string().uuid(), action: z.enum(["pause", "resume", "stop", "snapshot"]), state: snakeStateSchema.optional() }).safeParse(body);
  if (!parsed.success || (parsed.success && parsed.data.action === "snapshot" && !parsed.data.state)) return Response.json({ error: "Session update is invalid." }, { status: 400 });
  try {
    const [session] = await db.select({ id: liveSessions.id, gameId: liveSessions.gameId, status: liveSessions.status, settings: liveSessions.settings })
      .from(liveSessions).where(and(eq(liveSessions.id, parsed.data.id), eq(liveSessions.userId, user.id))).limit(1);
    if (!session) return Response.json({ error: "Session not found." }, { status: 404 });
    if (parsed.data.action === "snapshot") {
      const [game] = await db.select({ slug: games.slug }).from(games).where(eq(games.id, session.gameId)).limit(1);
      if (game?.slug !== "snake-live") return Response.json({ error: "Snapshots are not supported for this game." }, { status: 400 });
      const settings = { ...(session.settings as Record<string, unknown>), gameState: parsed.data.state };
      await db.update(liveSessions).set({ settings, updatedAt: new Date() }).where(eq(liveSessions.id, session.id));
      return Response.json({ ok: true });
    }
    const nextStatus = parsed.data.action === "stop" ? "stopped" : parsed.data.action === "pause" ? "paused" : "running";
    if (parsed.data.action === "resume" && session.status !== "paused") return Response.json({ error: "Only a paused session can resume." }, { status: 409 });
    if (parsed.data.action === "pause" && session.status !== "running") return Response.json({ error: "Only a running session can pause." }, { status: 409 });
    await db.update(liveSessions).set({ status: nextStatus, endedAt: nextStatus === "stopped" ? new Date() : null, updatedAt: new Date() }).where(eq(liveSessions.id, session.id));
    await writeAuditLog({ actorUserId: user.id, action: `game_session.${parsed.data.action}`, targetType: "live_session", targetId: session.id });
    return Response.json({ ok: true, status: nextStatus });
  } catch {
    return Response.json({ error: "Session update could not be saved." }, { status: 500 });
  }
}
