import { getSetting } from "@/lib/settings";

// Who may view / manage worker DOCUMENTS (the sensitive scans & photos), among
// the users who already hold the "workers" permission.
//
// Model (restricted by default): managers (admin/ceo/manager) and accountants
// always may — the accountant does the worker HR data entry (profiles, scans,
// photos), so they need document access as part of that role. Anyone else sees
// documents ONLY if the owner has explicitly designated them in Settings. An
// empty list therefore means "managers + accountants only".
export const WORKER_DOCS_OWNER_ROLES = ["admin", "ceo", "manager", "accountant"];

export async function workerDocsAllowIds(): Promise<string[]> {
  const raw = (await getSetting("worker_docs_access", "").catch(() => "")) || "";
  if (!raw) return [];
  try {
    const a = JSON.parse(raw);
    if (Array.isArray(a)) return a.filter((x) => typeof x === "string" && x);
  } catch { /* not JSON */ }
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

export function canAccessWorkerDocs(role: string, userId: string | undefined, allowIds: string[]): boolean {
  if (WORKER_DOCS_OWNER_ROLES.includes(role)) return true;
  // Restricted by default: only explicitly designated people may see documents.
  return !!userId && allowIds.includes(userId);
}
