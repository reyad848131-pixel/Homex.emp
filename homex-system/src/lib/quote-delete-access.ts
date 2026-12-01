import { getSetting } from "@/lib/settings";

// Who may delete a quotation (from inside the quote). Managers, admins, the CEO
// and accountants can always delete; in addition, specific employees designated
// in Settings are granted the same right. This is the "لا أحد يحذف إلا بإذن" rule
// with owner-controlled designation.
export const QUOTE_DELETE_BASE_ROLES = ["admin", "ceo", "manager", "accountant"];

// Extra employees granted delete rights, chosen in Settings and stored as a JSON
// array of employee ids (empty = only the base roles above).
export async function quoteDeleteEditorIds(): Promise<string[]> {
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

// A base-role holder, or an employee explicitly designated in Settings.
export function canDeleteQuotes(role: string, userId: string, editorIds: string[]): boolean {
  return QUOTE_DELETE_BASE_ROLES.includes(role) || editorIds.includes(userId);
}
