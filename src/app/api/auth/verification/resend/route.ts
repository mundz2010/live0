import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { emailVerificationTokens, users } from "@/db/schema";
import { appOrigin, sendTransactionalEmail } from "@/lib/email";
import { assertSameOrigin, consumeRateLimit, hashSecret, requestIpKey } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({ email: z.string().trim().email().max(320) });

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const rate = consumeRateLimit(`verify-resend:${requestIpKey(request)}`, 4, 15 * 60 * 1000);
  if (!rate.allowed) return Response.json({ error: "Too many requests. Try again later." }, { status: 429 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  try {
    const [user] = await db.select({ id: users.id, email: users.email, verified: users.emailVerified }).from(users).where(eq(users.email, parsed.data.email.toLowerCase())).limit(1);
    if (user && !user.verified) {
      await db.update(emailVerificationTokens).set({ consumedAt: new Date() }).where(and(eq(emailVerificationTokens.userId, user.id), isNull(emailVerificationTokens.consumedAt)));
      const token = randomBytes(32).toString("base64url");
      await db.insert(emailVerificationTokens).values({ userId: user.id, tokenHash: hashSecret(token), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
      const url = `${appOrigin(request.url)}/verify-email?token=${encodeURIComponent(token)}`;
      await sendTransactionalEmail({ to: user.email, subject: "Verify your LIVE TIKTOK GAME STUDIO account", html: `<p><a href="${url}">Verify your email address</a></p><p>This link expires in 24 hours.</p>` });
    }
    return Response.json({ ok: true, message: "If the address has an unverified account, a new link will be sent when email delivery is configured." });
  } catch {
    return Response.json({ error: "Request could not be completed." }, { status: 500 });
  }
}
