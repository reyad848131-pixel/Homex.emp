import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { CURTAIN_WORK_STATUSES } from "@/lib/curtain-orders";
import { normalizeCredential } from "@/lib/text";
import { tmsg } from "@/lib/i18n-server";

// Edit a curtain-order row. `id` is either a QUOTATION id (linked row — the
// tracking fields are upserted onto its CurtainOrder) or a standalone
// CurtainOrder id (external / imported row — updated directly, including its own
// customer fields). We tell them apart by looking the quotation up first.

const num = (v: unknown): number | null => {
  if (v === null || v === "" || v === undefined) return null;
  const n = Number(v);
  return isFinite(n) && n >= 0 ? n : null;
};

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role: string };
    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    // Fields common to both kinds.
    const common: Record<string, unknown> = {};
    if (body.advanceBillNo !== undefined) common.advanceBillNo = String(body.advanceBillNo || "").trim() || null;
    if (body.manufacturer !== undefined) common.manufacturer = String(body.manufacturer || "").trim() || null;
    if (body.ourPrice !== undefined) {
      if (body.ourPrice === null || body.ourPrice === "") common.ourPrice = null;
      else { const n = num(body.ourPrice); if (n === null) return NextResponse.json({ error: await tmsg("سعر غير صالح") }, { status: 400 }); common.ourPrice = n; }
    }
    if (body.outsidePrice !== undefined) { const n = num(body.outsidePrice); common.outsidePrice = n ?? 0; }
    if (body.workStatus !== undefined) {
      const st = String(body.workStatus || "");
      if (!(CURTAIN_WORK_STATUSES as readonly string[]).includes(st)) return NextResponse.json({ error: await tmsg("حالة غير صالحة") }, { status: 400 });
      common.workStatus = st;
    }

    const quotation = await prisma.quotation.findUnique({ where: { id }, select: { id: true } });

    if (quotation) {
      // LINKED row. The curtain-tracking fields live on the CurtainOrder, and the
      // delivery date is written back to the quotation. Identity fields (name,
      // phone, place) and the curtain count stay owned by the quotation — the
      // count in particular drives the measurements and prices, so it's read-only
      // here.
      if (Object.keys(common).length > 0) {
        await prisma.curtainOrder.upsert({ where: { quotationId: id }, create: { quotationId: id, ...common }, update: common });
      }
      if (body.deliveryDate !== undefined) {
        let dd: Date | null = null;
        if (body.deliveryDate) { const d = new Date(body.deliveryDate); if (isNaN(d.getTime())) return NextResponse.json({ error: await tmsg("تاريخ غير صالح") }, { status: 400 }); dd = d; }
        await prisma.quotation.update({ where: { id }, data: { deliveryDate: dd } });
      }
    } else {
      // STANDALONE row — update by its own id, including its customer fields.
      const existing = await prisma.curtainOrder.findUnique({ where: { id }, select: { id: true, quotationId: true } });
      if (!existing || existing.quotationId) return NextResponse.json({ error: "Not found" }, { status: 404 });
      const data = { ...common };
      if (body.customerName !== undefined) data.custName = String(body.customerName || "").trim() || null;
      if (body.phone !== undefined) data.custPhone = normalizeCredential(String(body.phone || "")) || null;
      if (body.phoneCode !== undefined) data.custPhoneCode = String(body.phoneCode || "").trim() || null;
      if (body.region !== undefined) data.place = String(body.region || "").trim() || null;
      if (body.curtainCount !== undefined) { const n = num(body.curtainCount); data.curtainCount = n === null ? null : Math.round(n); }
      if (body.deliveryDate !== undefined) {
        if (!body.deliveryDate) data.deliveryDate = null;
        else { const d = new Date(body.deliveryDate); if (isNaN(d.getTime())) return NextResponse.json({ error: await tmsg("تاريخ غير صالح") }, { status: 400 }); data.deliveryDate = d; }
      }
      if (Object.keys(data).length === 0) return NextResponse.json({ error: await tmsg("لا يوجد تغيير") }, { status: 400 });
      await prisma.curtainOrder.update({ where: { id }, data });
    }

    await logAction(user.id, "curtain_order_edit", "curtain_order", id, JSON.stringify(body)).catch(() => {});
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    console.error("API error [/api/curtain-orders/[id]] PATCH:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// Delete a STANDALONE row only. A linked row is removed by deleting/declining its
// quotation, not from here.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string };
    const { id } = await params;
    const existing = await prisma.curtainOrder.findUnique({ where: { id }, select: { id: true, quotationId: true } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (existing.quotationId) return NextResponse.json({ error: await tmsg("طلب مرتبط بكوتيشن — يُحذف من الكوتيشن"), code: "linked" }, { status: 400 });
    // Soft delete → goes to Trash, restorable.
    await prisma.curtainOrder.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: user.id } });
    await logAction(user.id, "curtain_order_delete", "curtain_order", id).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("API error [/api/curtain-orders/[id]] DELETE:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
