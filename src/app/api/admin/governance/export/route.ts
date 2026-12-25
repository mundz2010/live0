import { asc } from "drizzle-orm";
import { db } from "@/db";
import { legalChecklists, securityChecklists } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { ensureGovernanceChecklists } from "@/lib/governance";

export const runtime = "nodejs";
function csv(value: unknown): string {
  const text = Array.isArray(value) ? value.join(" | ") : typeof value === "string" ? value : value == null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}
function download(section: string, headers: string[], rows: unknown[][]) {
  const content = [headers.map(csv).join(","), ...rows.map((row) => row.map(csv).join(","))].join("\r\n");
  return new Response(`\uFEFF${content}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="studio-${section}-checklist.csv"`, "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  const section = new URL(request.url).searchParams.get("section");
  if (section !== "legal" && section !== "security") return Response.json({ error: "Choose legal or security." }, { status: 400 });
  const permission = section === "legal" ? "admin:legal" : "admin:security";
  if (!(await hasPermission(user.id, permission))) return Response.json({ error: "Permission denied." }, { status: 403 });
  try {
    await ensureGovernanceChecklists();
    if (section === "legal") {
      const rows = await db.select().from(legalChecklists).orderBy(asc(legalChecklists.category), asc(legalChecklists.title));
      const headers = ["item_key", "category", "title", "description", "status", "checked_by", "checked_at", "notes", "evidence"];
      const data = rows.map((row) => [row.itemKey, row.category, row.title, row.description, row.status, row.checkedBy, row.checkedAt?.toISOString(), row.notes, row.evidence]);
      return download(section, headers, data);
    }
    const rows = await db.select().from(securityChecklists).orderBy(asc(securityChecklists.category), asc(securityChecklists.title));
    const headers = ["item_key", "category", "title", "description", "severity", "verification", "status", "checked_by", "checked_at", "result", "evidence"];
    const data = rows.map((row) => [row.itemKey, row.category, row.title, row.description, row.severity, row.verification, row.status, row.checkedBy, row.checkedAt?.toISOString(), row.result, row.evidence]);
    return download(section, headers, data);
  } catch {
    return Response.json({ error: "Report could not be generated." }, { status: 500 });
  }
}
