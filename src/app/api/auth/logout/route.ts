import { NextResponse } from "next/server";
import { assertSameOrigin, getCurrentUser, revokeSession, writeAuditLog } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  try {
    const user = await getCurrentUser(request);
    const response = NextResponse.json({ ok: true });
    await revokeSession(request, response);
    if (user) await writeAuditLog({ actorUserId: user.id, action: "auth.logout", targetType: "session" });
    return response;
  } catch {
    return Response.json({ error: "Sign-out could not be completed." }, { status: 500 });
  }
}
