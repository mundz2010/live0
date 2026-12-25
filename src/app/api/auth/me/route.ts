import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ user: null }, { status: 401 });
    return Response.json({ user });
  } catch {
    return Response.json({ error: "Could not load the current account." }, { status: 500 });
  }
}
