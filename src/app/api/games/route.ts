import { asc } from "drizzle-orm";
import { db } from "@/db";
import { games } from "@/db/schema";
import { ensureGameCatalog } from "@/lib/catalog";

export const runtime = "nodejs";

export async function GET() {
  try {
    await ensureGameCatalog();
    const catalog = await db.select({ id: games.id, slug: games.slug, name: games.name, description: games.description, category: games.category, status: games.status })
      .from(games).orderBy(asc(games.name));
    return Response.json({ games: catalog });
  } catch {
    return Response.json({ error: "Game catalog is temporarily unavailable." }, { status: 500 });
  }
}
