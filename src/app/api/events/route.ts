import { and, desc, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { eventLogs } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    if (!(await hasPermission(user.id, "events:read"))) return Response.json({ error: "Permission denied." }, { status: 403 });
    const url = new URL(request.url);
    const since = url.searchParams.get("since");
    const parsedSince = since ? z.coerce.date().safeParse(since) : null;
    if (parsedSince && !parsedSince.success) return Response.json({ error: "Invalid event cursor." }, { status: 400 });
    const filters = [eq(eventLogs.userId, user.id)];
    if (parsedSince?.success) filters.push(gt(eventLogs.createdAt, parsedSince.data));
    const events = await db.select({ id: eventLogs.id, liveEventId: eventLogs.liveEventId, source: eventLogs.source, kind: eventLogs.kind, message: eventLogs.message, severity: eventLogs.severity, details: eventLogs.details, createdAt: eventLogs.createdAt })
      .from(eventLogs).where(and(...filters)).orderBy(desc(eventLogs.createdAt)).limit(100);
    return Response.json({ events });
  } catch {
    return Response.json({ error: "Event history could not be loaded." }, { status: 500 });
  }
}
