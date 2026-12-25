import { timingSafeEqual } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { oauthAccounts, roles, userProfiles, userRoles, users } from "@/db/schema";
import { createSession, ensureAccessControl, writeAuditLog } from "@/lib/auth";
import { appOrigin } from "@/lib/email";

export const runtime = "nodejs";
const profileSchema = z.object({ sub: z.string().min(1).max(255), email: z.string().email().max(320), email_verified: z.boolean(), name: z.string().max(200).optional() });

function cookie(request: Request, name: string): string | null {
  const entry = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice(name.length + 1)); } catch { return null; }
}

function clearOAuthCookies(response: NextResponse) {
  const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/api/auth/google", expires: new Date(0) };
  response.cookies.set("google_oauth_state", "", options);
  response.cookies.set("google_oauth_verifier", "", options);
}

function authError(request: Request) {
  const response = NextResponse.redirect(new URL("/?auth=google-error", appOrigin(request.url)));
  clearOAuthCookies(response);
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const savedState = cookie(request, "google_oauth_state");
  const verifier = cookie(request, "google_oauth_verifier");
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!code || !state || !savedState || !verifier || !clientId || !clientSecret) return authError(request);
  const supplied = Buffer.from(state);
  const expected = Buffer.from(savedState);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return authError(request);

  try {
    const origin = appOrigin(request.url);
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${origin}/api/auth/google/callback`;
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code", code_verifier: verifier }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!tokenResponse.ok) return authError(request);
    const tokenBody = await tokenResponse.json() as { access_token?: string };
    if (!tokenBody.access_token) return authError(request);
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenBody.access_token}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!profileResponse.ok) return authError(request);
    const profileParsed = profileSchema.safeParse(await profileResponse.json());
    if (!profileParsed.success || !profileParsed.data.email_verified) return authError(request);
    const profile = profileParsed.data;
    const email = profile.email.toLowerCase();

    await ensureAccessControl();
    const [linked] = await db.select({ userId: oauthAccounts.userId }).from(oauthAccounts)
      .where(eq(oauthAccounts.providerAccountId, profile.sub)).limit(1);
    let userId = linked?.userId;
    if (!userId) {
      const [existing] = await db.select({ id: users.id, emailVerified: users.emailVerified, status: users.status, deletedAt: users.deletedAt })
        .from(users).where(eq(users.email, email)).limit(1);
      if (existing) {
        if (!existing.emailVerified || existing.status !== "active" || existing.deletedAt) return authError(request);
        userId = existing.id;
      } else {
        const [userRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "user")).limit(1);
        if (!userRole) return authError(request);
        const [created] = await db.transaction(async (tx) => {
          const [user] = await tx.insert(users).values({ email, emailVerified: true, passwordHash: null }).returning({ id: users.id });
          await tx.insert(userProfiles).values({ userId: user.id, displayName: (profile.name || email.split("@")[0]).slice(0, 80) });
          await tx.insert(userRoles).values({ userId: user.id, roleId: userRole.id });
          return [user];
        });
        userId = created.id;
      }
      await db.insert(oauthAccounts).values({ userId, provider: "google", providerAccountId: profile.sub }).onConflictDoNothing();
      const [owner] = await db.select({ userId: oauthAccounts.userId }).from(oauthAccounts).where(eq(oauthAccounts.providerAccountId, profile.sub)).limit(1);
      if (!owner || owner.userId !== userId) return authError(request);
    }

    await db.update(users).set({ lastLoginAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
    const response = NextResponse.redirect(new URL("/?auth=google-success", origin));
    await createSession(userId, request, response);
    clearOAuthCookies(response);
    await writeAuditLog({ actorUserId: userId, action: "auth.google_login", targetType: "session" });
    return response;
  } catch {
    return authError(request);
  }
}
