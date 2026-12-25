import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { userProfiles, users } from "@/db/schema";
import { assertSameOrigin, consumeRateLimit, createSession, hashSecret, requestIpKey, verifyPassword, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";

const loginSchema = z.object({ email: z.string().trim().email().max(320), password: z.string().min(1).max(128) });

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid email or password." }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  const rate = consumeRateLimit(`login:${requestIpKey(request)}:${hashSecret(email).slice(0, 16)}`, 8, 15 * 60 * 1000);
  if (!rate.allowed) return Response.json({ error: "Too many sign-in attempts. Try again later." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });

  try {
    const [user] = await db.select({ id: users.id, email: users.email, passwordHash: users.passwordHash, emailVerified: users.emailVerified, status: users.status, deletedAt: users.deletedAt, displayName: userProfiles.displayName })
      .from(users).leftJoin(userProfiles, eq(userProfiles.userId, users.id)).where(eq(users.email, email)).limit(1);
    if (!user || user.deletedAt || user.status !== "active" || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return Response.json({ error: "Invalid email or password." }, { status: 401 });
    }
    if (!user.emailVerified) return Response.json({ error: "Verify your email before signing in. You can request another verification link." }, { status: 403 });

    await db.update(users).set({ lastLoginAt: new Date(), updatedAt: new Date() }).where(eq(users.id, user.id));
    const response = NextResponse.json({ ok: true, user: { id: user.id, email: user.email, displayName: user.displayName || user.email.split("@")[0] } });
    await createSession(user.id, request, response);
    await writeAuditLog({ actorUserId: user.id, action: "auth.login", targetType: "session" });
    return response;
  } catch {
    return Response.json({ error: "Sign-in is temporarily unavailable." }, { status: 500 });
  }
}
