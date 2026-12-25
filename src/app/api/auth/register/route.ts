import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { emailVerificationTokens, roles, userLegalAcceptances, userProfiles, userRoles, users } from "@/db/schema";
import { appOrigin, sendTransactionalEmail } from "@/lib/email";
import { assertSameOrigin, consumeRateLimit, ensureAccessControl, hashPassword, hashSecret, requestIpKey, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";

const registrationSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(12).max(128),
  displayName: z.string().trim().min(2).max(80).optional(),
  termsAccepted: z.literal(true),
});

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const rate = consumeRateLimit(`register:${requestIpKey(request)}`, 5, 15 * 60 * 1000);
  if (!rate.allowed) return Response.json({ error: "Too many attempts. Try again later." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Enter a valid email and a password with at least 12 characters." }, { status: 400 });

  const email = parsed.data.email.toLowerCase();
  try {
    await ensureAccessControl();
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) return Response.json({ error: "This email cannot be registered. Try signing in or resetting your password." }, { status: 409 });
    const passwordHash = await hashPassword(parsed.data.password);
    const [userRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "user")).limit(1);
    if (!userRole) throw new Error("Default role is unavailable");

    const created = await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ email, passwordHash }).returning({ id: users.id });
      await tx.insert(userProfiles).values({ userId: user.id, displayName: parsed.data.displayName || email.split("@")[0] });
      await tx.insert(userRoles).values({ userId: user.id, roleId: userRole.id });
      await tx.insert(userLegalAcceptances).values([
        { userId: user.id, documentSlug: "terms-of-service", version: "2026-01" },
        { userId: user.id, documentSlug: "privacy-policy", version: "2026-01" },
      ]);
      return user;
    });

    const rawToken = randomBytes(32).toString("base64url");
    await db.insert(emailVerificationTokens).values({
      userId: created.id,
      tokenHash: hashSecret(rawToken),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    const verifyUrl = `${appOrigin(request.url)}/verify-email?token=${encodeURIComponent(rawToken)}`;
    const emailSent = await sendTransactionalEmail({
      to: email,
      subject: "Verify your LIVE TIKTOK GAME STUDIO account",
      html: `<p>Confirm your email address to activate your account.</p><p><a href="${verifyUrl}">Verify email</a></p><p>This link expires in 24 hours. If you did not create this account, ignore this message.</p>`,
    });
    await writeAuditLog({ actorUserId: created.id, action: "account.register", targetType: "user", targetId: created.id });
    return Response.json({
      ok: true,
      emailDeliveryConfigured: emailSent,
      message: emailSent ? "Account created. Check your email to verify it." : "Account created, but verification email could not be delivered. Configure the email provider and request a new link.",
    }, { status: 201 });
  } catch {
    return Response.json({ error: "Registration could not be completed." }, { status: 500 });
  }
}
