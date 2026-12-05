import { getSetting } from "@/lib/settings";

// Who may view / manage worker DOCUMENTS (the sensitive scans & photos), among
// the users who already hold the "workers" permission.
//
// Model (opt-in restriction, no lock-out risk): managers always may. If the
// owner has NOT designated anyone in Settings, everyone with the workers
// permission keeps access (current behaviour). Once the owner designates
// specific people, access narrows to managers + those people.
export const WORKER_DOCS_OWNER_ROLES = ["admin", "ceo", "manager"];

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
  if (!allowIds.length) return true; // unrestricted by default
  return !!userId && allowIds.includes(userId);
}
