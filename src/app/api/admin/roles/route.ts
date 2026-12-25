import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { permissions, rolePermissions, roles } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await getCurrentUser(request);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await hasPermission(user.id, "admin:users"))) return Response.json({ error: "Permission denied." }, { status: 403 });
  try {
    const rows = await db.select({ roleId: roles.id, role: roles.name, description: roles.description, permissionKey: permissions.key, permissionDescription: permissions.description })
      .from(roles).leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id)).leftJoin(permissions, eq(rolePermissions.permissionId, permissions.id)).orderBy(asc(roles.name), asc(permissions.key));
    const grouped = new Map<string, { id: string; role: string; description: string; permissions: { key: string; description: string }[] }>();
    for (const row of rows) {
      const role = grouped.get(row.roleId) || { id: row.roleId, role: row.role, description: row.description, permissions: [] };
      if (row.permissionKey) role.permissions.push({ key: row.permissionKey, description: row.permissionDescription || "" });
      grouped.set(row.roleId, role);
    }
    return Response.json({ roles: [...grouped.values()] });
  } catch {
    return Response.json({ error: "Role permissions could not be loaded." }, { status: 500 });
  }
}
