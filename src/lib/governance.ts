import { db } from "@/db";
import { legalChecklists, securityChecklists } from "@/db/schema";
import { legalChecklistDefinitions, securityChecklistDefinitions } from "@/modules/governance/checklists";

export async function ensureGovernanceChecklists(): Promise<void> {
  await Promise.all([
    db.insert(legalChecklists).values([...legalChecklistDefinitions]).onConflictDoNothing({ target: legalChecklists.itemKey }),
    db.insert(securityChecklists).values([...securityChecklistDefinitions]).onConflictDoNothing({ target: securityChecklists.itemKey }),
  ]);
}
