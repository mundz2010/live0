import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { passwordResetTokens, sessions, users } from "@/db/schema";
import { assertSameOrigin, hashPassword, hashSecret, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({ token: z.string().min(32).max(200), password: z.string().min(12).max(128) });

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Use a valid reset link and a password with at least 12 characters." }, { status: 400 });
  try {
    const tokenHash = hashSecret(parsed.data.token);
    const [reset] = await db.select({ id: passwordResetTokens.id, userId: passwordResetTokens.userId }).from(passwordResetTokens)
      .where(and(eq(passwordResetTokens.tokenHash, tokenHash), isNull(passwordResetTokens.consumedAt), gt(passwordResetTokens.expiresAt, new Date()))).limit(1);
    if (!reset) return Response.json({ error: "Reset link is invalid or expired." }, { status: 400 });
    const newHash = await hashPassword(parsed.data.password);
    await db.transaction(async (tx) => {
      const consumed = await tx.update(passwordResetTokens).set({ consumedAt: new Date() })
        .where(and(eq(passwordResetTokens.id, reset.id), isNull(passwordResetTokens.consumedAt), gt(passwordResetTokens.expiresAt, new Date())))
        .returning({ id: passwordResetTokens.id });
      if (!consumed.length) throw new Error("RESET_TOKEN_USED");
      await tx.update(users).set({ passwordHash: newHash, updatedAt: new Date() }).where(eq(users.id, reset.userId));
      await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, reset.userId), isNull(sessions.revokedAt)));
    });
    await writeAuditLog({ actorUserId: reset.userId, action: "account.password_reset", targetType: "user", targetId: reset.userId });
    return Response.json({ ok: true, message: "Password updated. Sign in with your new password." });
  } catch (error) {
    if (error instanceof Error && error.message === "RESET_TOKEN_USED") return Response.json({ error: "Reset link is invalid or expired." }, { status: 400 });
    return Response.json({ error: "Password reset could not be completed." }, { status: 500 });
  }
}
