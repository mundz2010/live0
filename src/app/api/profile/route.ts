import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userProfiles, users } from "@/db/schema";
import { assertSameOrigin, getCurrentUser, hasPermission, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    const [profile] = await db.select({ email: users.email, emailVerified: users.emailVerified, displayName: userProfiles.displayName, timezone: userProfiles.timezone, locale: userProfiles.locale, createdAt: users.createdAt })
      .from(users).leftJoin(userProfiles, eq(userProfiles.userId, users.id)).where(eq(users.id, user.id)).limit(1);
    return Response.json({ profile });
  } catch {
    return Response.json({ error: "Profile could not be loaded." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "profile:manage"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({ displayName: z.string().trim().min(2).max(80), timezone: z.string().trim().min(2).max(80), locale: z.enum(["vi", "en"]) }).safeParse(body);
  if (!parsed.success) return Response.json({ error: "Profile values are invalid." }, { status: 400 });
  try {
    await db.insert(userProfiles).values({ userId: user.id, ...parsed.data, updatedAt: new Date() })
      .onConflictDoUpdate({ target: userProfiles.userId, set: { ...parsed.data, updatedAt: new Date() } });
    await writeAuditLog({ actorUserId: user.id, action: "profile.update", targetType: "user", targetId: user.id });
    return Response.json({ ok: true, profile: parsed.data });
  } catch {
    return Response.json({ error: "Profile could not be saved." }, { status: 500 });
  }
}
