import { and, desc, eq, like } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, legalChecklists, securityChecklists } from "@/db/schema";
import { assertSameOrigin, getCurrentUser, hasPermission, writeAuditLog } from "@/lib/auth";
import { ensureGovernanceChecklists } from "@/lib/governance";

export const runtime = "nodejs";
const sectionSchema = z.enum(["legal", "security"]);
const statusSchema = z.enum(["not_checked", "pass", "fail", "needs_verification", "not_applicable"]);

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    const section = sectionSchema.safeParse(new URL(request.url).searchParams.get("section"));
    if (!section.success) return Response.json({ error: "Choose legal or security." }, { status: 400 });
    const permission = section.data === "legal" ? "admin:legal" : "admin:security";
    if (!(await hasPermission(user.id, permission))) return Response.json({ error: "Permission denied." }, { status: 403 });
    await ensureGovernanceChecklists();
    const category = new URL(request.url).searchParams.get("category");
    if (section.data === "legal") {
      const items = category ? await db.select().from(legalChecklists).where(eq(legalChecklists.category, category)).orderBy(legalChecklists.category, legalChecklists.title) : await db.select().from(legalChecklists).orderBy(legalChecklists.category, legalChecklists.title);
      const history = await db.select({ id: auditLogs.id, action: auditLogs.action, targetId: auditLogs.targetId, metadata: auditLogs.metadata, createdAt: auditLogs.createdAt }).from(auditLogs).where(like(auditLogs.action, "governance.legal.%")).orderBy(desc(auditLogs.createdAt)).limit(30);
      return Response.json({ section: "legal", items, history, summary: summarize(items.map((item) => item.status)) });
    }
    const items = category ? await db.select().from(securityChecklists).where(eq(securityChecklists.category, category)).orderBy(securityChecklists.category, securityChecklists.title) : await db.select().from(securityChecklists).orderBy(securityChecklists.category, securityChecklists.title);
    const history = await db.select({ id: auditLogs.id, action: auditLogs.action, targetId: auditLogs.targetId, metadata: auditLogs.metadata, createdAt: auditLogs.createdAt }).from(auditLogs).where(like(auditLogs.action, "governance.security.%")).orderBy(desc(auditLogs.createdAt)).limit(30);
    const highRisk = items.filter((item) => item.severity === "critical" && item.status !== "pass").length;
    return Response.json({ section: "security", items, history, summary: { ...summarize(items.map((item) => item.status)), highRisk } });
  } catch {
    return Response.json({ error: "Governance center could not be loaded." }, { status: 500 });
  }
}

function summarize(statuses: string[]) {
  return {
    total: statuses.length,
    checked: statuses.filter((status) => status !== "not_checked").length,
    notChecked: statuses.filter((status) => status === "not_checked").length,
    notPassed: statuses.filter((status) => !["pass", "not_applicable"].includes(status)).length,
    passed: statuses.filter((status) => status === "pass").length,
    needsVerification: statuses.filter((status) => status === "needs_verification").length,
  };
}

const updateSchema = z.object({
  section: sectionSchema,
  itemKey: z.string().min(1).max(100),
  status: statusSchema,
  notes: z.string().max(4000).optional(),
  result: z.string().max(4000).optional(),
  evidence: z.array(z.string().trim().min(1).max(500)).max(12).optional(),
});

export async function PATCH(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Checklist update is invalid." }, { status: 400 });
  const permission = parsed.data.section === "legal" ? "admin:legal" : "admin:security";
  if (!(await hasPermission(user.id, permission))) return Response.json({ error: "Permission denied." }, { status: 403 });
  try {
    await ensureGovernanceChecklists();
    const checkedAt = parsed.data.status === "not_checked" ? null : new Date();
    let previousStatus: string | undefined;
    if (parsed.data.section === "legal") {
      const [existing] = await db.select({ status: legalChecklists.status }).from(legalChecklists).where(eq(legalChecklists.itemKey, parsed.data.itemKey)).limit(1);
      if (!existing) return Response.json({ error: "Checklist item not found." }, { status: 404 });
      previousStatus = existing.status;
      await db.update(legalChecklists).set({ status: parsed.data.status, notes: parsed.data.notes ?? null, evidence: parsed.data.evidence ?? [], checkedBy: checkedAt ? user.id : null, checkedAt, updatedAt: new Date() }).where(eq(legalChecklists.itemKey, parsed.data.itemKey));
    } else {
      const [existing] = await db.select({ status: securityChecklists.status }).from(securityChecklists).where(eq(securityChecklists.itemKey, parsed.data.itemKey)).limit(1);
      if (!existing) return Response.json({ error: "Checklist item not found." }, { status: 404 });
      previousStatus = existing.status;
      await db.update(securityChecklists).set({ status: parsed.data.status, result: parsed.data.result ?? null, evidence: parsed.data.evidence ?? [], checkedBy: checkedAt ? user.id : null, checkedAt, updatedAt: new Date() }).where(eq(securityChecklists.itemKey, parsed.data.itemKey));
    }
    await writeAuditLog({ actorUserId: user.id, action: `governance.${parsed.data.section}.update`, targetType: "checklist", targetId: parsed.data.itemKey, metadata: { previousStatus, status: parsed.data.status } });
    return Response.json({ ok: true, itemKey: parsed.data.itemKey, status: parsed.data.status });
  } catch {
    return Response.json({ error: "Checklist update could not be saved." }, { status: 500 });
  }
}
