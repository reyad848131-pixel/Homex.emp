import { getSetting, setSetting } from "@/lib/settings";
import { prisma } from "@/lib/prisma";

// Who may delete a quotation (from inside the quote). The two permanent owners
// (Riyad / Salim, by civil id) always may; EVERYONE else — managers and
// accountants included — is granted the right ONLY when designated in Settings.
// This gives the owners full per-person control from the Settings list.
export const QUOTE_DELETE_OWNER_CIVIL_IDS = ["2016", "1389"];

// Roles that used to grant deletion automatically (before the switch to full
// per-person control). Kept only to seed the designation list once, so nobody
// who could delete before silently loses the right at deploy.
export const QUOTE_DELETE_LEGACY_ROLES = ["admin", "ceo", "manager", "accountant"];

async function readEditorIds(): Promise<string[]> {
  const raw = (await getSetting("quote_delete_editors", "").catch(() => "")) || "";
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return arr.filter((x) => typeof x === "string" && x);
  } catch {
    // not JSON — treat as a comma list
  }
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

// One-time migration: seed the designation list with everyone who could delete
// under the old role-based rule (excluding the permanent owners, who are always
// allowed anyway), so the switch to per-person control preserves current access.
// Guarded by a flag so it runs only once; on failure it leaves the flag unset to
// retry later.
export async function ensureQuoteDeleteMigrated(): Promise<void> {
  const done = await getSetting("quote_delete_migrated", "").catch(() => "");
  if (done === "1") return;
  try {
    const holders = await prisma.employee.findMany({
      where: { role: { in: QUOTE_DELETE_LEGACY_ROLES } },
      select: { id: true, civilId: true },
    });
    const existing = await readEditorIds();
    const seeded = holders
      .filter((e) => !QUOTE_DELETE_OWNER_CIVIL_IDS.includes(e.civilId || ""))
      .map((e) => e.id);
    const merged = Array.from(new Set([...existing, ...seeded]));
    await setSetting("quote_delete_editors", JSON.stringify(merged));
    await setSetting("quote_delete_migrated", "1");
  } catch {
    // leave the flag unset so the seed retries on the next check
  }
}

// Extra employees granted delete rights, chosen in Settings and stored as a JSON
// array of employee ids. Runs the one-time migration first so the list reflects
// everyone who could delete before per-person control was introduced.
export async function quoteDeleteEditorIds(): Promise<string[]> {
  await ensureQuoteDeleteMigrated();
  return readEditorIds();
}

// An owner (always), or an employee explicitly designated in Settings.
export function canDeleteQuotes(civilId: string, userId: string, editorIds: string[]): boolean {
  return QUOTE_DELETE_OWNER_CIVIL_IDS.includes(civilId) || editorIds.includes(userId);
}
