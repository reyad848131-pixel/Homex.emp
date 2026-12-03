import { getSetting } from "@/lib/settings";

// Who may edit the ITEMS/PRICES of a LOCKED quotation (one that is signed,
// accepted, invoiced, or has payments). The manager roles always may; in
// addition, specific employees designated in Settings are granted the same
// right — this is the owner-controlled "edit locked quotes" grant, so e.g. the
// accountant can be allowed without changing their role.
export const LOCKED_EDIT_BASE_ROLES = ["admin", "ceo", "manager"];

// Extra employees granted the locked-edit right, chosen in Settings and stored
// as a JSON array of employee ids (empty = only the base roles above).
export async function lockedEditEditorIds(): Promise<string[]> {
  const raw = (await getSetting("locked_edit_editors", "").catch(() => "")) || "";
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return arr.filter((x) => typeof x === "string" && x);
  } catch {
    // not JSON — treat as a comma list
  }
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

// A base-role holder, or an employee explicitly designated in Settings.
export function canEditLockedQuote(role: string, userId: string, editorIds: string[]): boolean {
  return LOCKED_EDIT_BASE_ROLES.includes(role) || editorIds.includes(userId);
}
