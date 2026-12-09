import { getSetting } from "@/lib/settings";
import { userCan } from "@/lib/permissions";

// Who may use the Store. Anyone whose ROLE grants the "store" permission (store
// keeper + managers) always may; on top of that, specific employees can be
// designated in Settings (e.g. the accountant) without changing their role.
export async function storeAccessIds(): Promise<string[]> {
  const raw = (await getSetting("store_access", "").catch(() => "")) || "";
  if (!raw) return [];
  try {
    const a = JSON.parse(raw);
    if (Array.isArray(a)) return a.filter((x) => typeof x === "string" && x);
  } catch { /* not JSON */ }
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

// Sync check when the caller already has the permission result + allow-list.
export function canUseStoreWith(hasStorePerm: boolean, userId: string | undefined, allowIds: string[]): boolean {
  return hasStorePerm || (!!userId && allowIds.includes(userId));
}

// Async check for API routes.
export async function canUseStore(role: string, userId: string | undefined): Promise<boolean> {
  if (await userCan(role, "store")) return true;
  if (!userId) return false;
  return (await storeAccessIds()).includes(userId);
}
