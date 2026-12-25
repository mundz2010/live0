import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { roles, sessions, userProfiles, userRoles, users } from "@/db/schema";
import { assertSameOrigin, ensureAccessControl, getCurrentUser, hasPermission, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser(request);
    if (!actor) return Response.json({ error: "Sign in required." }, { status: 401 });
    if (!(await hasPermission(actor.id, "admin:users"))) return Response.json({ error: "Permission denied." }, { status: 403 });
    const rows = await db.select({ id: users.id, email: users.email, status: users.status, emailVerified: users.emailVerified, createdAt: users.createdAt, lastLoginAt: users.lastLoginAt, displayName: userProfiles.displayName, role: roles.name })
      .from(users).leftJoin(userProfiles, eq(users.id, userProfiles.userId)).leftJoin(userRoles, eq(users.id, userRoles.userId)).leftJoin(roles, eq(userRoles.roleId, roles.id))
      .where(sql`${users.deletedAt} is null`).orderBy(desc(users.createdAt)).limit(200);
    const userMap = new Map<string, { id: string; email: string; status: string; emailVerified: boolean; createdAt: Date; lastLoginAt: Date | null; displayName: string | null; roles: string[] }>();
    for (const row of rows) {
      const existing = userMap.get(row.id) ?? { id: row.id, email: row.email, status: row.status, emailVerified: row.emailVerified, createdAt: row.createdAt, lastLoginAt: row.lastLoginAt, displayName: row.displayName, roles: [] };
      if (row.role) existing.roles.push(row.role);
      userMap.set(row.id, existing);
    }
    return Response.json({ users: [...userMap.values()] });
  } catch {
    return Response.json({ error: "User list could not be loaded." }, { status: 500 });
  }
}

const updateSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), userId: z.string().uuid(), status: z.enum(["active", "locked"]) }),
  z.object({ action: z.literal("role"), userId: z.string().uuid(), role: z.enum(["user", "admin"]), grant: z.boolean() }),
]);

export async function PATCH(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const actor = await getCurrentUser(request);
  if (!actor) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(actor.id, "admin:users"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "User change is invalid." }, { status: 400 });
  if (parsed.data.action === "status" && parsed.data.userId === actor.id && parsed.data.status === "locked") return Response.json({ error: "You cannot lock your own administrator account." }, { status: 400 });
  if (parsed.data.action === "role" && parsed.data.userId === actor.id && parsed.data.role === "admin" && !parsed.data.grant) return Response.json({ error: "You cannot remove your own administrator role." }, { status: 400 });
  try {
    const [target] = await db.select({ id: users.id, status: users.status }).from(users).where(and(eq(users.id, parsed.data.userId), sql`${users.deletedAt} is null`)).limit(1);
    if (!target) return Response.json({ error: "User not found." }, { status: 404 });
    if (parsed.data.action === "status") {
      await db.update(users).set({ status: parsed.data.status, updatedAt: new Date() }).where(eq(users.id, target.id));
      if (parsed.data.status === "locked") await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, target.id), sql`${sessions.revokedAt} is null`));
      await writeAuditLog({ actorUserId: actor.id, action: "admin.user_status", targetType: "user", targetId: target.id, metadata: { status: parsed.data.status } });
      return Response.json({ ok: true });
    }

    await ensureAccessControl();
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, parsed.data.role)).limit(1);
    if (!role) return Response.json({ error: "Role not found." }, { status: 404 });
    if (parsed.data.role === "admin" && !parsed.data.grant) {
      const [adminCount] = await db.select({ value: sql<number>`count(*)::int` }).from(userRoles).where(eq(userRoles.roleId, role.id));
      if ((adminCount?.value ?? 0) <= 1) return Response.json({ error: "The last administrator role cannot be removed." }, { status: 409 });
    }
    if (parsed.data.grant) await db.insert(userRoles).values({ userId: target.id, roleId: role.id }).onConflictDoNothing();
    else await db.delete(userRoles).where(and(eq(userRoles.userId, target.id), eq(userRoles.roleId, role.id)));
    await writeAuditLog({ actorUserId: actor.id, action: parsed.data.grant ? "admin.user_role_grant" : "admin.user_role_revoke", targetType: "user", targetId: target.id, metadata: { role: parsed.data.role } });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "User change could not be completed." }, { status: 500 });
  }
}
