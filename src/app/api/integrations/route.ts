import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { liveAccounts } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "Sign in to view integrations." }, { status: 401 });
    const providerId = process.env.LIVE_PROVIDER_ID || null;
    const ingressConfigured = Boolean(providerId && process.env.LIVE_PROVIDER_WEBHOOK_SECRET);
    const accounts = providerId ? await db.select({ id: liveAccounts.id, provider: liveAccounts.provider, handle: liveAccounts.handle, status: liveAccounts.status, connectedAt: liveAccounts.connectedAt })
      .from(liveAccounts).where(and(eq(liveAccounts.userId, user.id), eq(liveAccounts.provider, providerId))) : [];
    return Response.json({ providerId, ingressConfigured, providerVerified: false, status: ingressConfigured ? "configured_unverified" : "not_configured", accounts, note: "OAuth sign-in does not grant permission to read LIVE gifts. A provider contract, credentials and an end-to-end event verification are still required." });
  } catch {
    return Response.json({ error: "Integration status could not be loaded." }, { status: 500 });
  }
}
