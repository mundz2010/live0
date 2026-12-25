import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { privacyRequests } from "@/db/schema";
import { assertSameOrigin, getCurrentUser, hasPermission, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";
const requestSchema = z.object({ requestType: z.enum(["access", "correction", "deletion", "portability", "objection"]), notes: z.string().trim().max(1500).optional() });

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    if (!(await hasPermission(user.id, "privacy:manage"))) return Response.json({ error: "Permission denied." }, { status: 403 });
    const requests = await db.select({ id: privacyRequests.id, requestType: privacyRequests.requestType, status: privacyRequests.status, notes: privacyRequests.notes, createdAt: privacyRequests.createdAt, resolvedAt: privacyRequests.resolvedAt })
      .from(privacyRequests).where(eq(privacyRequests.userId, user.id)).orderBy(desc(privacyRequests.createdAt));
    return Response.json({ requests });
  } catch {
    return Response.json({ error: "Privacy requests could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "privacy:manage"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Choose a supported privacy request type." }, { status: 400 });
  try {
    const [created] = await db.insert(privacyRequests).values({ userId: user.id, requestType: parsed.data.requestType, notes: parsed.data.notes ?? null }).returning({ id: privacyRequests.id, requestType: privacyRequests.requestType, status: privacyRequests.status, createdAt: privacyRequests.createdAt });
    await writeAuditLog({ actorUserId: user.id, action: "privacy.request_create", targetType: "privacy_request", targetId: created.id, metadata: { requestType: created.requestType } });
    return Response.json({ request: created, message: "Request recorded. An administrator must review and respond." }, { status: 201 });
  } catch {
    return Response.json({ error: "Privacy request could not be created." }, { status: 500 });
  }
}
