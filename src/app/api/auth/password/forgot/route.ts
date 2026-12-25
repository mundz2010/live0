import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { passwordResetTokens, users } from "@/db/schema";
import { appOrigin, sendTransactionalEmail } from "@/lib/email";
import { assertSameOrigin, consumeRateLimit, hashSecret, requestIpKey } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({ email: z.string().trim().email().max(320) });

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const rate = consumeRateLimit(`password-forgot:${requestIpKey(request)}`, 4, 15 * 60 * 1000);
  if (!rate.allowed) return Response.json({ error: "Too many requests. Try again later." }, { status: 429 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  try {
    const [user] = await db.select({ id: users.id, email: users.email }).from(users)
      .where(and(eq(users.email, parsed.data.email.toLowerCase()), eq(users.emailVerified, true), eq(users.status, "active"), isNull(users.deletedAt))).limit(1);
    if (user) {
      await db.update(passwordResetTokens).set({ consumedAt: new Date() }).where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.consumedAt)));
      const token = randomBytes(32).toString("base64url");
      await db.insert(passwordResetTokens).values({ userId: user.id, tokenHash: hashSecret(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) });
      const url = `${appOrigin(request.url)}/reset-password?token=${encodeURIComponent(token)}`;
      await sendTransactionalEmail({ to: user.email, subject: "Reset your LIVE TIKTOK GAME STUDIO password", html: `<p><a href="${url}">Choose a new password</a></p><p>This link expires in 30 minutes. Ignore this message if you did not request a reset.</p>` });
    }
    return Response.json({ ok: true, message: "If the account can be recovered, password reset instructions will be sent when email delivery is configured." });
  } catch {
    return Response.json({ error: "Request could not be completed." }, { status: 500 });
  }
}
