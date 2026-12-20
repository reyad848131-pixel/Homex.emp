import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseStore } from "@/lib/store-access";
import { roundMoney } from "@/lib/utils";
import { tmsg } from "@/lib/i18n-server";

// POST: record a stock movement and adjust the balance atomically.
//   in    { type:"in",    qty, reason? }
//   out   { type:"out",   qty, workerId?, reason? }
//   count { type:"count", actual, reason? }   (sets absolute stock)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; name?: string; role?: string };
    if (!(await canUseStore(String(user.role || ""), user.id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { id } = await params;
    const body = await req.json();
    const type = body.type;
    if (!["in", "out", "count"].includes(type)) return NextResponse.json({ error: await tmsg("نوع غير صالح") }, { status: 400 });

    const result = await prisma.$transaction(async (tx) => {
      const p = await tx.storeProduct.findUnique({ where: { id }, select: { id: true, stock: true } });
      if (!p) return { error: "not_found" as const };

      let delta: number, balance: number;
      if (type === "count") {
        const actual = Number(body.actual);
        if (!isFinite(actual) || actual < 0) return { error: "bad_qty" as const };
        balance = roundMoney(actual);
        delta = roundMoney(balance - p.stock);
      } else {
        const qty = Number(body.qty);
        if (!isFinite(qty) || qty <= 0) return { error: "bad_qty" as const };
        if (type === "out") {
          if (qty > p.stock) return { error: "over" as const };
          delta = -roundMoney(qty);
        } else {
          delta = roundMoney(qty);
        }
        balance = roundMoney(p.stock + delta);
      }

      await tx.storeProduct.update({ where: { id }, data: { stock: balance } });
      const mv = await tx.storeMovement.create({
        data: {
          productId: id, type, delta, balance,
          workerId: type === "out" && typeof body.workerId === "string" && body.workerId ? body.workerId : null,
          supplier: type === "in" && typeof body.supplier === "string" && body.supplier.trim() ? body.supplier.trim().slice(0, 120) : null,
          reason: typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 300) : null,
          byId: user.id, byName: user.name || null,
        },
      });
      return { balance, movement: mv };
    });

    if ("error" in result) {
      if (result.error === "not_found") return NextResponse.json({ error: "Not found" }, { status: 404 });
      if (result.error === "over") return NextResponse.json({ error: await tmsg("الكمية أكبر من الرصيد المتاح"), code: "over" }, { status: 400 });
      return NextResponse.json({ error: await tmsg("كمية غير صالحة") }, { status: 400 });
    }
    return NextResponse.json({ ok: true, balance: result.balance });
  } catch (e) {
    console.error("API error [store movement POST]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
