import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseStore } from "@/lib/store-access";
import { roundMoney } from "@/lib/utils";
import { logAction } from "@/lib/audit";
import { tmsg } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

// POST: apply a full physical stock count in one go.
//   { items: [{ id, actual }, ...] }
// Each item sets the product's stock to the counted value and logs a "count"
// movement with the difference. Items whose actual equals the current stock are
// skipped (no movement). Each product is updated in its own transaction so one
// bad row can't roll back the whole count.
export async function POST(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; name?: string; role?: string };
    if (!(await canUseStore(String(user.role || ""), user.id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const items: { id?: string; actual?: unknown }[] = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) return NextResponse.json({ error: await tmsg("لا يوجد عناصر") }, { status: 400 });

    let updated = 0;
    for (const it of items) {
      if (!it.id) continue;
      const actual = Number(it.actual);
      if (!isFinite(actual) || actual < 0) continue;
      try {
        const changed = await prisma.$transaction(async (tx) => {
          const p = await tx.storeProduct.findUnique({ where: { id: it.id as string }, select: { stock: true } });
          if (!p) return false;
          const balance = roundMoney(actual);
          const delta = roundMoney(balance - p.stock);
          if (delta === 0) return false; // no change — skip
          await tx.storeProduct.update({ where: { id: it.id as string }, data: { stock: balance } });
          await tx.storeMovement.create({
            data: { productId: it.id as string, type: "count", delta, balance, reason: "جرد شامل", byId: user.id, byName: user.name || null },
          });
          return true;
        });
        if (changed) updated++;
      } catch { /* skip a bad row */ }
    }
    await logAction(user.id, "store_count", "store", undefined, `counted ${updated}/${items.length}`).catch(() => {});
    return NextResponse.json({ ok: true, updated });
  } catch (e) {
    console.error("API error [/api/store/count]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
