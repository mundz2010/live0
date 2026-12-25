import { and, count, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { eventLogs, giftMappings, liveSessions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ensureGameCatalog } from "@/lib/catalog";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in to load workspace statistics." }, { status: 401 });
    await ensureGameCatalog();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [sessionResult, eventResult, mappingResult] = await Promise.all([
      db.select({ value: count() }).from(liveSessions).where(and(eq(liveSessions.userId, user.id), inArray(liveSessions.status, ["live", "running"]))),
      db.select({ value: count() }).from(eventLogs).where(and(eq(eventLogs.userId, user.id), gte(eventLogs.createdAt, today))),
      db.select({ value: count() }).from(giftMappings).where(eq(giftMappings.userId, user.id)),
    ]);
    return Response.json({ stats: { activeSessions: sessionResult[0]?.value ?? 0, eventsToday: eventResult[0]?.value ?? 0, giftMappings: mappingResult[0]?.value ?? 0 } });
  } catch {
    return Response.json({ error: "Workspace statistics could not be loaded." }, { status: 500 });
  }
}
