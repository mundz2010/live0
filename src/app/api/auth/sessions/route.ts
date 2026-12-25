import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { assertSameOrigin, getCurrentUser, hashSecret, SESSION_COOKIE, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";

function sessionToken(request: Request): string | null {
  const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1)); } catch { return null; }
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    const active = await db.select({ id: sessions.id, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt, expiresAt: sessions.expiresAt, userAgent: sessions.userAgent })
      .from(sessions).where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt))).orderBy(desc(sessions.lastSeenAt));
    const currentToken = sessionToken(request);
    const [current] = currentToken ? await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.tokenHash, hashSecret(currentToken))).limit(1) : [];
    return Response.json({ sessions: active.map((entry) => ({ ...entry, current: entry.id === current?.id })) });
  } catch {
    return Response.json({ error: "Could not load sessions." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    const currentToken = sessionToken(request);
    if (!currentToken) return Response.json({ error: "Current session not found." }, { status: 401 });
    await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt), ne(sessions.tokenHash, hashSecret(currentToken))));
    await writeAuditLog({ actorUserId: user.id, action: "auth.sessions_revoke_others", targetType: "session" });
    return NextResponse.json({ ok: true, message: "Other sessions have been revoked." });
  } catch {
    return Response.json({ error: "Could not revoke other sessions." }, { status: 500 });
  }
}
