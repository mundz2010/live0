import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { eventLogs, giftMappings, liveAccounts, liveEvents, liveSessions } from "@/db/schema";

type RouteContext = { params: Promise<{ provider: string }> };
export const runtime = "nodejs";

const providerEventSchema = z.object({
  eventId: z.string().trim().min(1).max(255),
  accountId: z.string().trim().min(1).max(255),
  type: z.enum(["gift", "comment", "like", "follow", "share", "viewer_count"]),
  giftName: z.string().trim().max(120).optional(),
  comment: z.string().max(500).optional(),
  userHandle: z.string().trim().max(100).optional(),
  viewerCount: z.number().int().min(0).max(2_000_000).optional(),
  count: z.number().int().min(0).max(1_000_000).optional(),
  occurredAt: z.string().datetime().optional(),
}).superRefine((event, context) => {
  if (event.type === "gift" && !event.giftName) context.addIssue({ code: "custom", message: "Gift name required", path: ["giftName"] });
  if (event.type === "comment" && !event.comment) context.addIssue({ code: "custom", message: "Comment required", path: ["comment"] });
});

const envelopeSchema = z.object({ events: z.array(providerEventSchema).min(1).max(50) });

function validSignature(raw: string, received: string | null, secret: string): boolean {
  if (!received) return false;
  const suppliedHex = received.replace(/^sha256=/i, "");
  if (!/^[a-f0-9]{64}$/i.test(suppliedHex)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const supplied = Buffer.from(suppliedHex, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(request: Request, context: RouteContext) {
  const { provider } = await context.params;
  const configuredProvider = process.env.LIVE_PROVIDER_ID;
  const secret = process.env.LIVE_PROVIDER_WEBHOOK_SECRET;
  if (!configuredProvider || !secret || configuredProvider !== provider) return Response.json({ error: "No live event provider is configured for this endpoint." }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 128_000) return Response.json({ error: "Request body is too large." }, { status: 413 });
  if (!validSignature(raw, request.headers.get("x-provider-signature"), secret)) return Response.json({ error: "Invalid provider signature." }, { status: 401 });
  let parsedJson: unknown;
  try { parsedJson = JSON.parse(raw); } catch { return Response.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const parsed = envelopeSchema.safeParse(parsedJson);
  if (!parsed.success) return Response.json({ error: "Provider event payload is invalid." }, { status: 400 });

  try {
    const accountIds = [...new Set(parsed.data.events.map((event) => event.accountId))];
    const accounts = await db.select({ id: liveAccounts.id, userId: liveAccounts.userId, providerUserId: liveAccounts.providerUserId })
      .from(liveAccounts).where(and(eq(liveAccounts.provider, provider), eq(liveAccounts.status, "connected")));
    const accountByProviderId = new Map(accounts.filter((account) => accountIds.includes(account.providerUserId)).map((account) => [account.providerUserId, account]));
    let accepted = 0;
    let duplicates = 0;
    let ignored = 0;

    for (const event of parsed.data.events) {
      const account = accountByProviderId.get(event.accountId);
      if (!account) { ignored += 1; continue; }
      const outcome = await db.transaction(async (tx) => {
        const [session] = await tx.select({ id: liveSessions.id, gameId: liveSessions.gameId })
          .from(liveSessions)
          .where(and(eq(liveSessions.userId, account.userId), eq(liveSessions.liveAccountId, account.id), inArray(liveSessions.status, ["live", "running"])))
          .orderBy(desc(liveSessions.startedAt)).limit(1);
        const payload = {
          eventType: event.type,
          giftName: event.giftName,
          comment: event.comment,
          userHandle: event.userHandle,
          viewerCount: event.viewerCount,
          count: event.count,
          occurredAt: event.occurredAt,
        };
        const [inserted] = await tx.insert(liveEvents).values({
          provider,
          providerEventId: event.eventId,
          userId: account.userId,
          liveSessionId: session?.id ?? null,
          eventType: event.type,
          payload,
          processStatus: session ? "received" : "ignored_no_live_session",
        }).onConflictDoNothing({ target: [liveEvents.provider, liveEvents.providerEventId] }).returning({ id: liveEvents.id });
        if (!inserted) return "duplicate" as const;

        let mappedAction: unknown = null;
        let processStatus = session ? "unmapped" : "ignored_no_live_session";
        if (session && event.type === "gift" && event.giftName) {
          const [mapping] = await tx.select({ id: giftMappings.id, action: giftMappings.action })
            .from(giftMappings)
            .where(and(
              eq(giftMappings.userId, account.userId),
              eq(giftMappings.gameId, session.gameId),
              eq(giftMappings.provider, provider),
              eq(giftMappings.enabled, true),
              sql`lower(${giftMappings.giftKey}) = lower(${event.giftName})`,
            )).limit(1);
          if (mapping) { mappedAction = mapping.action; processStatus = "processed"; }
        }
        await tx.update(liveEvents).set({ processStatus, processedAt: new Date() }).where(eq(liveEvents.id, inserted.id));
        const eventName = event.type === "gift" ? `${event.giftName} gift` : event.type === "comment" ? "Comment" : event.type.replaceAll("_", " ");
        await tx.insert(eventLogs).values({
          userId: account.userId,
          liveEventId: inserted.id,
          source: provider,
          kind: event.type,
          message: `${eventName} event received${mappedAction ? " and mapped" : ""}.`,
          details: { gameId: session?.gameId ?? null, action: mappedAction, eventId: inserted.id, providerEventId: event.eventId },
        });
        return "accepted" as const;
      });
      if (outcome === "duplicate") duplicates += 1;
      else accepted += 1;
    }
    return Response.json({ ok: true, accepted, duplicates, ignored });
  } catch {
    return Response.json({ error: "Event processing failed; the provider may retry safely." }, { status: 500 });
  }
}
