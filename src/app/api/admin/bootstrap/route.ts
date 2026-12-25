import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { roles, userProfiles, userRoles, users } from "@/db/schema";
import { assertSameOrigin, consumeRateLimit, ensureAccessControl, hashPassword, requestIpKey, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({ email: z.string().trim().email().max(320), password: z.string().min(12).max(128), displayName: z.string().trim().min(2).max(80).optional() });

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  if (process.env.NODE_ENV === "production" && request.headers.get("x-forwarded-proto") !== "https") return Response.json({ error: "Bootstrap requires HTTPS in production." }, { status: 400 });
  const rate = consumeRateLimit(`admin-bootstrap:${requestIpKey(request)}`, 3, 60 * 60 * 1000);
  if (!rate.allowed) return Response.json({ error: "Too many attempts." }, { status: 429 });
  const configuredToken = process.env.ADMIN_BOOTSTRAP_TOKEN;
  const suppliedToken = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!configuredToken || configuredToken.length < 32) return Response.json({ error: "Admin bootstrap is not enabled. Configure a random token of at least 32 characters." }, { status: 503 });
  const expected = Buffer.from(configuredToken);
  const supplied = Buffer.from(suppliedToken);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Enter a valid email and a password with at least 12 characters." }, { status: 400 });
  try {
    await ensureAccessControl();
    const [adminRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "admin")).limit(1);
    if (!adminRole) throw new Error("Admin role missing");
    const [existingAdmin] = await db.select({ userId: userRoles.userId }).from(userRoles).where(eq(userRoles.roleId, adminRole.id)).limit(1);
    if (existingAdmin) return Response.json({ error: "An administrator already exists. Bootstrap has been permanently disabled." }, { status: 409 });
    const email = parsed.data.email.toLowerCase();
    const [existingEmail] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existingEmail) return Response.json({ error: "That email already belongs to an account; bootstrap will not elevate existing users." }, { status: 409 });
    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ email, passwordHash, emailVerified: true }).returning({ id: users.id });
      await tx.insert(userProfiles).values({ userId: user.id, displayName: parsed.data.displayName || email.split("@")[0] });
      await tx.insert(userRoles).values({ userId: user.id, roleId: adminRole.id });
      return [user];
    });
    await writeAuditLog({ actorUserId: created.id, action: "admin.bootstrap", targetType: "user", targetId: created.id });
    return Response.json({ ok: true, message: "Initial administrator created. Sign in with the submitted credentials; bootstrap is now disabled." }, { status: 201 });
  } catch {
    return Response.json({ error: "Admin bootstrap could not be completed." }, { status: 500 });
  }
}
