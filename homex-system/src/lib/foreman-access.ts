import { getSetting } from "@/lib/settings";
import { prisma } from "@/lib/prisma";

// Who may open the Foreman console (worker board, install crews, reports).
// Riyad and Salim (by civil id) always; plus anyone designated in Settings —
// typically the foreman (Othman).
export const FOREMAN_OWNER_CIVIL_IDS = ["2016", "1389"];

export async function foremanAccessIds(): Promise<string[]> {
  const raw = (await getSetting("foreman_access", "").catch(() => "")) || "";
  let ids: string[] = [];
  if (raw) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) ids = arr.filter((x) => typeof x === "string" && x);
      else ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
    } catch {
      // not JSON — treat as a comma list
      ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }
  // Anyone holding the "foreman" role gets console access automatically, so
  // assigning the role is enough — no separate Settings step required.
  const roleForemen = await prisma.employee
    .findMany({ where: { role: "foreman" }, select: { id: true } })
    .catch(() => [] as { id: string }[]);
  return Array.from(new Set([...ids, ...roleForemen.map((e) => e.id)]));
}

export function canAccessForeman(civilId: string, userId: string, editorIds: string[]): boolean {
  return FOREMAN_OWNER_CIVIL_IDS.includes(civilId) || editorIds.includes(userId);
}
