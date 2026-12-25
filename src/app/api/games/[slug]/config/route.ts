import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { gameConfigs, games } from "@/db/schema";
import { ensureGameCatalog } from "@/lib/catalog";
import { getCurrentUser, hasPermission } from "@/lib/auth";

type RouteContext = { params: Promise<{ slug: string }> };
export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext) {
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "games:configure"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  try {
    await ensureGameCatalog();
    const { slug } = await context.params;
    const [game] = await db.select({ id: games.id, status: games.status }).from(games).where(eq(games.slug, slug)).limit(1);
    if (!game || game.status !== "active") return Response.json({ error: "Game is not available." }, { status: 404 });
    const [saved] = await db.select({ config: gameConfigs.config }).from(gameConfigs)
      .where(and(eq(gameConfigs.userId, user.id), eq(gameConfigs.gameId, game.id))).limit(1);
    return Response.json({ config: saved?.config ?? { speed: 7, difficulty: "normal" } });
  } catch {
    return Response.json({ error: "Game settings could not be loaded." }, { status: 500 });
  }
}

export async function PUT(request: Request, context: RouteContext) {
  if (request.headers.get("origin") && new URL(request.headers.get("origin")!).host !== new URL(request.url).host) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "games:configure"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({ speed: z.number().int().min(3).max(15), difficulty: z.enum(["easy", "normal", "hard"]) }).safeParse(body);
  if (!parsed.success) return Response.json({ error: "Speed or difficulty is invalid." }, { status: 400 });
  try {
    await ensureGameCatalog();
    const { slug } = await context.params;
    const [game] = await db.select({ id: games.id, status: games.status }).from(games).where(eq(games.slug, slug)).limit(1);
    if (!game || game.status !== "active") return Response.json({ error: "Game is not available." }, { status: 404 });
    const [result] = await db.insert(gameConfigs).values({ userId: user.id, gameId: game.id, config: parsed.data, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [gameConfigs.userId, gameConfigs.gameId], set: { config: parsed.data, updatedAt: new Date() } })
      .returning({ config: gameConfigs.config });
    return Response.json({ config: result.config });
  } catch {
    return Response.json({ error: "Game settings could not be saved." }, { status: 500 });
  }
}
