import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { permissions, rolePermissions, roles, sessions, userProfiles, userRoles, users } from "@/db/schema";

export const SESSION_COOKIE = "studio_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

const permissionDefinitions = [
  ["games:read", "View the game library"],
  ["games:play", "Run an available game"],
  ["games:configure", "Save personal game settings"],
  ["events:read", "View own event history"],
  ["mappings:manage", "Manage own gift mappings"],
  ["profile:manage", "Manage own account profile"],
  ["privacy:manage", "Create and manage own privacy requests"],
  ["admin:users", "Manage platform users and roles"],
  ["admin:legal", "Manage legal checklist and documents"],
  ["admin:security", "Manage security checklist"],
  ["admin:settings", "Manage system integrations and settings"],
  ["admin:logs", "Review platform audit and event logs"],
] as const;

const userPermissionKeys = ["games:read", "games:play", "games:configure", "events:read", "mappings:manage", "profile:manage", "privacy:manage"];

export type AuthUser = {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
};

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (error, derived) => {
      if (error) reject(error);
      else resolve(derived as Buffer);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveKey(password, salt);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string | null): Promise<boolean> {
  if (!storedHash) return false;
  const [algorithm, saltHex, keyHex] = storedHash.split("$");
  if (algorithm !== "scrypt" || !saltHex || !keyHex) return false;
  try {
    const expected = Buffer.from(keyHex, "hex");
    const actual = await deriveKey(password, Buffer.from(saltHex, "hex"));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export async function ensureAccessControl(): Promise<void> {
  await db.insert(roles).values([
    { name: "user", description: "Standard account" },
    { name: "admin", description: "Platform administrator" },
  ]).onConflictDoNothing({ target: roles.name });

  await db.insert(permissions).values(permissionDefinitions.map(([key, description]) => ({ key, description }))).onConflictDoNothing({ target: permissions.key });

  const [roleRows, permissionRows] = await Promise.all([
    db.select().from(roles),
    db.select().from(permissions),
  ]);
  const userRole = roleRows.find((role) => role.name === "user");
  const adminRole = roleRows.find((role) => role.name === "admin");
  if (!userRole || !adminRole) throw new Error("Role bootstrap failed");
  const allowed = new Set(userPermissionKeys);
  const assignments = permissionRows.flatMap((permission) => [
    ...(allowed.has(permission.key) ? [{ roleId: userRole.id, permissionId: permission.id }] : []),
    { roleId: adminRole.id, permissionId: permission.id },
  ]);
  if (assignments.length) {
    await db.insert(rolePermissions).values(assignments).onConflictDoNothing();
  }
}

export async function assignRole(userId: string, roleName: "user" | "admin"): Promise<void> {
  await ensureAccessControl();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  if (!role) throw new Error("Role is not available");
  await db.insert(userRoles).values({ userId, roleId: role.id }).onConflictDoNothing();
}

export function assertSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export function requestIpKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "unknown";
}

const rateBuckets = new Map<string, { count: number; resetsAt: number }>();

export function consumeRateLimit(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const current = rateBuckets.get(key);
  if (!current || current.resetsAt <= now) {
    rateBuckets.set(key, { count: 1, resetsAt: now + windowMs });
    if (rateBuckets.size > 5000) {
      for (const [bucketKey, bucket] of rateBuckets) if (bucket.resetsAt <= now) rateBuckets.delete(bucketKey);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
  current.count += 1;
  return { allowed: current.count <= limit, retryAfterSeconds: Math.max(1, Math.ceil((current.resetsAt - now) / 1000)) };
}

export async function createSession(userId: string, request: Request, response: NextResponse): Promise<void> {
  const rawToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const agent = request.headers.get("user-agent")?.slice(0, 500) ?? null;
  await db.insert(sessions).values({
    userId,
    tokenHash: hashSecret(rawToken),
    expiresAt,
    userAgent: agent,
  });
  response.cookies.set(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function revokeSession(request: Request, response: NextResponse): Promise<void> {
  const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const rawToken = cookie?.slice(SESSION_COOKIE.length + 1);
  if (rawToken) {
    await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.tokenHash, hashSecret(decodeURIComponent(rawToken))), isNull(sessions.revokedAt)));
  }
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires: new Date(0) });
}

export async function getCurrentUser(request: Request): Promise<AuthUser | null> {
  const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const rawToken = cookie?.slice(SESSION_COOKIE.length + 1);
  if (!rawToken) return null;
  let token: string;
  try {
    token = decodeURIComponent(rawToken);
  } catch {
    return null;
  }
  const [row] = await db.select({
    id: users.id,
    email: users.email,
    status: users.status,
    profileName: userProfiles.displayName,
  }).from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(
      eq(sessions.tokenHash, hashSecret(token)),
      isNull(sessions.revokedAt),
      gt(sessions.expiresAt, new Date()),
      isNull(users.deletedAt),
      eq(users.status, "active"),
    )).limit(1);
  if (!row) return null;
  const userRoleRows = await db.select({ name: roles.name }).from(userRoles).innerJoin(roles, eq(userRoles.roleId, roles.id)).where(eq(userRoles.userId, row.id));
  return { id: row.id, email: row.email, displayName: row.profileName || row.email.split("@")[0], roles: userRoleRows.map((role) => role.name) };
}

export async function hasPermission(userId: string, permissionKey: string): Promise<boolean> {
  const [row] = await db.select({ id: permissions.id }).from(userRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(and(eq(userRoles.userId, userId), eq(permissions.key, permissionKey))).limit(1);
  return Boolean(row);
}

export async function writeAuditLog(input: {
  actorUserId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const { auditLogs } = await import("@/db/schema");
  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    metadata: input.metadata ?? {},
  });
}
