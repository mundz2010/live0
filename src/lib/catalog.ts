import { db } from "@/db";
import { games } from "@/db/schema";

export const gameCatalog = [
  { slug: "snake-live", name: "Snake LIVE", description: "A keyboard- and touch-playable snake arena with an event-ready action engine.", category: "arcade", status: "active" },
  { slug: "stickman-fight", name: "Stickman Fight", description: "Planned live-interactive combat game. Gameplay module is not yet available.", category: "action", status: "planned" },
  { slug: "zombie-survival", name: "Zombie Survival", description: "Planned survival module. Gameplay module is not yet available.", category: "survival", status: "planned" },
  { slug: "tower-defense", name: "Tower Defense", description: "Planned strategy module. Gameplay module is not yet available.", category: "strategy", status: "planned" },
] as const;

export async function ensureGameCatalog(): Promise<void> {
  await db.insert(games).values([...gameCatalog]).onConflictDoNothing({ target: games.slug });
}
