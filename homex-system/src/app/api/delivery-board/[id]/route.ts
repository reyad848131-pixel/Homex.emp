import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { boardEditorId, canEditBoard, DELIVERY_STATUSES } from "@/lib/delivery-board";
import { tmsg } from "@/lib/i18n-server";

// Edit a delivery-board entry. Only the designated board editor (or an owner)
// may write. The board is a STANDALONE planning sheet: date/time/duration/
// location/notes are saved to the board_* columns only, so they NEVER change the
// real contract delivery date or anything the work board, delivery schedule or
// reports read. Adding / removing from the board and the board-specific delivery
// status live here too.

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role: string };
    const { id } = await params;

    const editorId = await boardEditorId();
    if (!canEditBoard(user.role, user.id, editorId)) {
      return NextResponse.json({ error: await tmsg("غير مصرّح — تعديل لوحة التوصيلات للمالك والمحرّر المحدّد فقط"), code: "forbidden" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const data: Record<string, unknown> = {};

    if (typeof body.onDeliveryBoard === "boolean") {
      data.onDeliveryBoard = body.onDeliveryBoard;
      // First time an order is placed on the board, seed its board_* planning
      // fields from the real delivery_* values so it appears where it currently
      // is. After that the board owns these fields and the real ones are frozen.
      if (body.onDeliveryBoard === true) {
        const cur = await prisma.quotation.findUnique({
          where: { id },
          select: { boardDate: true, deliveryDate: true, deliveryTime: true, deliveryDays: true, deliveryLocation: true, workNotes: true },
        });
        if (cur && cur.boardDate == null) {
          if (body.deliveryDate === undefined && cur.deliveryDate) data.boardDate = cur.deliveryDate;
          if (body.deliveryTime === undefined && cur.deliveryTime) data.boardTime = cur.deliveryTime;
          if (body.deliveryDays === undefined && cur.deliveryDays) data.boardDays = cur.deliveryDays;
          if (body.deliveryLocation === undefined && cur.deliveryLocation) data.boardLocation = cur.deliveryLocation;
          if (body.workNotes === undefined && cur.workNotes) data.boardNotes = cur.workNotes;
        }
      }
    }

    // All of these write to the board_* columns ONLY — the real delivery_* fields
    // (used by the work board, schedule and reports) are never touched here.
    if (body.deliveryDate !== undefined) {
      if (body.deliveryDate === null || body.deliveryDate === "") {
        data.boardDate = null;
        data.boardTime = null;
      } else {
        const d = new Date(body.deliveryDate);
        if (isNaN(d.getTime())) return NextResponse.json({ error: await tmsg("تاريخ غير صالح") }, { status: 400 });
        data.boardDate = d;
      }
    }
    if (body.deliveryTime !== undefined) data.boardTime = body.deliveryTime || null;
    if (body.deliveryDays !== undefined) data.boardDays = Math.max(1, Math.min(14, parseInt(String(body.deliveryDays), 10) || 1));
    if (body.deliveryLocation !== undefined) data.boardLocation = body.deliveryLocation || null;
    if (body.workNotes !== undefined) data.boardNotes = body.workNotes || null;
    if (body.deliveryStatus !== undefined) {
      const st = String(body.deliveryStatus || "");
      if (!(DELIVERY_STATUSES as readonly string[]).includes(st)) return NextResponse.json({ error: await tmsg("حالة غير صالحة") }, { status: 400 });
      data.deliveryStatus = st || null;
      // The board is independent: a status change here does NOT touch the real
      // deliveredAt / workflow that KPIs and other screens read.
    }

    if (Object.keys(data).length === 0) return NextResponse.json({ error: await tmsg("لا يوجد تغيير") }, { status: 400 });

    const updated = await prisma.quotation.update({ where: { id }, data });
    await logAction(user.id, "delivery_board_edit", "quotation", id, JSON.stringify(body)).catch(() => {});
    return NextResponse.json({ ok: true, id: updated.id });
  } catch (e) {
    console.error("API error [/api/delivery-board/[id]]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
