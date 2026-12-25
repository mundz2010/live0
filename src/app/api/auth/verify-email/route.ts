import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { emailVerificationTokens, users } from "@/db/schema";
import { assertSameOrigin, hashSecret, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";
const verifySchema = z.object({ token: z.string().min(32).max(200) });

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Verification link is invalid or expired." }, { status: 400 });
  try {
    const tokenHash = hashSecret(parsed.data.token);
    const [token] = await db.select({ id: emailVerificationTokens.id, userId: emailVerificationTokens.userId })
      .from(emailVerificationTokens)
      .where(and(eq(emailVerificationTokens.tokenHash, tokenHash), isNull(emailVerificationTokens.consumedAt), gt(emailVerificationTokens.expiresAt, new Date())))
      .limit(1);
    if (!token) return Response.json({ error: "Verification link is invalid or expired." }, { status: 400 });
    const consumed = await db.update(emailVerificationTokens).set({ consumedAt: new Date() })
      .where(and(eq(emailVerificationTokens.id, token.id), isNull(emailVerificationTokens.consumedAt))).returning({ id: emailVerificationTokens.id });
    if (!consumed.length) return Response.json({ error: "Verification link has already been used." }, { status: 409 });
    await db.update(users).set({ emailVerified: true, updatedAt: new Date() }).where(eq(users.id, token.userId));
    await writeAuditLog({ actorUserId: token.userId, action: "account.email_verified", targetType: "user", targetId: token.userId });
    return Response.json({ ok: true, message: "Email verified. You can now sign in." });
  } catch {
    return Response.json({ error: "Email verification is temporarily unavailable." }, { status: 500 });
  }
}
