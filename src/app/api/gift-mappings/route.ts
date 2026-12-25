import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { games, giftMappings } from "@/db/schema";
import { getCurrentUser, hasPermission, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";
const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("spawn_food") }),
  z.object({ type: z.literal("bonus"), amount: z.number().int().min(1).max(100).default(3) }),
  z.object({ type: z.literal("win") }),
  z.object({ type: z.literal("lose") }),
]);
const createSchema = z.object({ gameId: z.string().uuid(), provider: z.string().trim().min(2).max(60).default("tiktok-live"), giftKey: z.string().trim().min(1).max(120), action: actionSchema });

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    if (!(await hasPermission(user.id, "mappings:manage"))) return Response.json({ error: "Permission denied." }, { status: 403 });
    const mappings = await db.select({ id: giftMappings.id, gameId: giftMappings.gameId, gameName: games.name, provider: giftMappings.provider, giftKey: giftMappings.giftKey, action: giftMappings.action, enabled: giftMappings.enabled, createdAt: giftMappings.createdAt })
      .from(giftMappings).innerJoin(games, eq(giftMappings.gameId, games.id)).where(eq(giftMappings.userId, user.id)).orderBy(asc(giftMappings.giftKey));
    return Response.json({ mappings });
  } catch {
    return Response.json({ error: "Gift mappings could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "mappings:manage"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Choose a supported game, gift name and event action." }, { status: 400 });
  try {
    const [game] = await db.select({ id: games.id, status: games.status }).from(games).where(eq(games.id, parsed.data.gameId)).limit(1);
    if (!game || game.status !== "active") return Response.json({ error: "This game is not currently playable." }, { status: 400 });
    const [mapping] = await db.insert(giftMappings).values({
      userId: user.id,
      gameId: game.id,
      provider: parsed.data.provider.toLowerCase(),
      giftKey: parsed.data.giftKey,
      action: parsed.data.action,
    }).returning({ id: giftMappings.id, giftKey: giftMappings.giftKey, action: giftMappings.action, enabled: giftMappings.enabled });
    await writeAuditLog({ actorUserId: user.id, action: "gift_mapping.create", targetType: "gift_mapping", targetId: mapping.id });
    return Response.json({ mapping }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") return Response.json({ error: "A mapping for this gift already exists." }, { status: 409 });
    return Response.json({ error: "Gift mapping could not be saved." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "mappings:manage"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({ id: z.string().uuid(), enabled: z.boolean() }).safeParse(body);
  if (!parsed.success) return Response.json({ error: "Choose a mapping and enabled state." }, { status: 400 });
  const [updated] = await db.update(giftMappings).set({ enabled: parsed.data.enabled, updatedAt: new Date() })
    .where(and(eq(giftMappings.id, parsed.data.id), eq(giftMappings.userId, user.id))).returning({ id: giftMappings.id, enabled: giftMappings.enabled });
  if (!updated) return Response.json({ error: "Mapping not found." }, { status: 404 });
  await writeAuditLog({ actorUserId: user.id, action: "gift_mapping.update", targetType: "gift_mapping", targetId: updated.id, metadata: { enabled: updated.enabled } });
  return Response.json({ mapping: updated });
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "mappings:manage"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id");
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return Response.json({ error: "Invalid mapping id." }, { status: 400 });
  const [deleted] = await db.delete(giftMappings).where(and(eq(giftMappings.id, parsedId.data), eq(giftMappings.userId, user.id))).returning({ id: giftMappings.id });
  if (!deleted) return Response.json({ error: "Mapping not found." }, { status: 404 });
  await writeAuditLog({ actorUserId: user.id, action: "gift_mapping.delete", targetType: "gift_mapping", targetId: deleted.id });
  return Response.json({ ok: true });
}
