import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cookiePreferences } from "@/db/schema";
import { assertSameOrigin, getCurrentUser, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";
const preferenceSchema = z.object({
  anonymousId: z.string().uuid().optional(),
  analytics: z.boolean(),
  marketing: z.boolean(),
  functional: z.boolean(),
});

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    const anonymousId = new URL(request.url).searchParams.get("anonymousId");
    const parsedId = anonymousId ? z.string().uuid().safeParse(anonymousId) : null;
    if (!user && parsedId && !parsedId.success) return Response.json({ error: "Invalid preference identifier." }, { status: 400 });
    const whereClause = user ? eq(cookiePreferences.userId, user.id) : parsedId?.success ? eq(cookiePreferences.anonymousId, parsedId.data) : undefined;
    if (!whereClause) return Response.json({ preferences: null });
    const [preferences] = await db.select({ necessary: cookiePreferences.necessary, analytics: cookiePreferences.analytics, marketing: cookiePreferences.marketing, functional: cookiePreferences.functional, policyVersion: cookiePreferences.policyVersion, updatedAt: cookiePreferences.updatedAt })
      .from(cookiePreferences).where(whereClause).limit(1);
    return Response.json({ preferences: preferences ?? null });
  } catch {
    return Response.json({ error: "Cookie preferences could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = preferenceSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Cookie preference choice is invalid." }, { status: 400 });
  try {
    const user = await getCurrentUser(request);
    if (!user && !parsed.data.anonymousId) return Response.json({ error: "A preference identifier is required." }, { status: 400 });
    const whereClause = user ? eq(cookiePreferences.userId, user.id) : eq(cookiePreferences.anonymousId, parsed.data.anonymousId!);
    const preference = { necessary: true, analytics: parsed.data.analytics, marketing: parsed.data.marketing, functional: parsed.data.functional, policyVersion: process.env.COOKIE_POLICY_VERSION || "2026-01", updatedAt: new Date() };
    const [existing] = await db.select({ id: cookiePreferences.id }).from(cookiePreferences).where(whereClause).limit(1);
    if (existing) {
      await db.update(cookiePreferences).set(preference).where(eq(cookiePreferences.id, existing.id));
    } else {
      await db.insert(cookiePreferences).values({ ...preference, userId: user?.id ?? null, anonymousId: user ? null : parsed.data.anonymousId! });
    }
    if (user) await writeAuditLog({ actorUserId: user.id, action: "privacy.cookie_preferences_update", targetType: "cookie_preferences" });
    return Response.json({ ok: true, preferences: { ...preference } });
  } catch {
    return Response.json({ error: "Cookie preferences could not be saved." }, { status: 500 });
  }
}
