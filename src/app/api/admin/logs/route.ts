import { and, desc, eq, gte, ilike, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    if (!(await hasPermission(user.id, "admin:logs"))) return Response.json({ error: "Permission denied." }, { status: 403 });
    const url = new URL(request.url);
    const filters = [];
    const action = url.searchParams.get("action");
    const userId = url.searchParams.get("userId");
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    if (action) filters.push(ilike(auditLogs.action, `%${action.slice(0, 80)}%`));
    if (userId && z.string().uuid().safeParse(userId).success) filters.push(eq(auditLogs.actorUserId, userId));
    if (from && z.coerce.date().safeParse(from).success) filters.push(gte(auditLogs.createdAt, new Date(from)));
    if (to && z.coerce.date().safeParse(to).success) filters.push(lte(auditLogs.createdAt, new Date(to)));
    const logs = await db.select({ id: auditLogs.id, actorUserId: auditLogs.actorUserId, action: auditLogs.action, targetType: auditLogs.targetType, targetId: auditLogs.targetId, metadata: auditLogs.metadata, createdAt: auditLogs.createdAt })
      .from(auditLogs).where(filters.length ? and(...filters) : undefined).orderBy(desc(auditLogs.createdAt)).limit(200);
    return Response.json({ logs });
  } catch {
    return Response.json({ error: "Audit log could not be loaded." }, { status: 500 });
  }
}
