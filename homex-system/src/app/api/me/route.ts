import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { getRolePermissions } from "@/lib/permissions";
import { priceEditorIds, canEditPrice } from "@/lib/price-permission";
import { foremanAccessIds, canAccessForeman } from "@/lib/foreman-access";
import { lockedEditEditorIds, canEditLockedQuote } from "@/lib/locked-edit-access";

export async function GET() {
  const session = await getAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const user = session.user as any;
  const permissions = (await getRolePermissions(user.role).catch(() => [])) as string[];
  const has = (p: string) => permissions.includes(p as any);
  const privileged = user.role === "admin" || user.role === "ceo" || user.role === "manager";
  const editorIds = await priceEditorIds().catch(() => [] as string[]);
  const foremanIds = await foremanAccessIds().catch(() => [] as string[]);
  const lockedEditors = await lockedEditEditorIds().catch(() => [] as string[]);

  const res = NextResponse.json({
    id: user.id,
    name: user.name,
    role: user.role,
    civilId: user.civilId,
    permissions,
    // Convenience flags the client uses to hide controls / redact money.
    canSeeFinancials: privileged || has("financials"),
    canManageCustomers: privileged || has("customers"),
    canEditDeliveries: privileged || has("work_orders") || has("deliveries"),
    // Permanent owners (Riyad / Salim by civil id) + designated employees only.
    canEditPrice: canEditPrice(user.civilId, user.id, editorIds),
    // Foreman/owner: may edit production item components (not arrived/arrived/installed).
    canForeman: canAccessForeman(user.civilId, user.id, foremanIds),
    // May edit the items/prices of a LOCKED (signed/invoiced/paid) quote:
    // manager roles + employees designated in Settings (e.g. the accountant).
    canEditLocked: canEditLockedQuote(user.role, user.id, lockedEditors),
  });
  res.headers.set("Cache-Control", "private, max-age=30, stale-while-revalidate=120");
  return res;
}
