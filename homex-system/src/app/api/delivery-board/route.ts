import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { roundMoney } from "@/lib/utils";
import { normalizeCredential } from "@/lib/text";
import { boardEditorId, canEditBoard } from "@/lib/delivery-board";
import { applyQuoteLocations } from "@/lib/quote-location";
import { getLocale, type Locale } from "@/lib/i18n-server";
import { govLabel, wilayatLabel } from "@/lib/oman-locations-i18n";

// Monthly delivery board: a curated, one-editor organisational view of
// deliveries. Data is pulled live from the quotations, so it always reflects
// the real customer / amount / dates, and edits made here (via the [id] route)
// write straight back to the quotation and show everywhere.

export const dynamic = "force-dynamic";

function entryShape(q: any, locale: Locale = "ar") {
  const paid = roundMoney((q.payments || []).reduce((s: number, p: any) => s + p.amount, 0));
  const regionParts = [govLabel(q.customer?.governorate || "", locale), wilayatLabel(q.customer?.wilayat || "", locale)].filter(Boolean);
  // The board is independent of the work board / schedule: show its own board_*
  // values, falling back to the real delivery_* only until they are seeded.
  const bDate = q.boardDate ?? q.deliveryDate;
  const bLocation = q.boardLocation ?? q.deliveryLocation;
  return {
    id: q.id,
    quoteNumber: q.quoteNumber,
    customerName: q.customer?.name || "",
    phone: q.customer?.phone || "",
    phoneCode: q.customer?.phoneCode || "",
    governorate: q.customer?.governorate || "",
    wilayat: q.customer?.wilayat || "",
    address: q.customer?.address || "",
    region: bLocation || regionParts.join(" – "),
    deliveryDate: bDate ? bDate.toISOString() : null,
    deliveryTime: q.boardTime ?? q.deliveryTime ?? "",
    deliveryDays: Math.max(1, q.boardDays ?? q.deliveryDays ?? 1),
    deliveryStatus: q.deliveryStatus || "",
    workNotes: q.boardNotes ?? q.workNotes ?? "",
    status: q.status,
    itemCount: q._count?.items ?? 0,
    total: q.total,
    advanceAmount: q.advanceAmount,
    paid,
    remaining: roundMoney(Math.max(q.total - paid, 0)),
  };
}

export async function GET(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role: string };
    const { searchParams } = new URL(req.url);

    // Everyone may view; only the owner + designated editor may edit.
    const editorId = await boardEditorId();
    const canEdit = canEditBoard(user.role, user.id, editorId);

    // Search mode: find quotations to add to the board (by name / number / phone).
    const q = (searchParams.get("q") || "").trim();
    if (q) {
      const norm = normalizeCredential(q);
      const results = await prisma.quotation.findMany({
        where: {
          OR: [
            { quoteNumber: { contains: norm, mode: "insensitive" } },
            { originalNumber: { contains: norm, mode: "insensitive" } },
            { customer: { name: { contains: q, mode: "insensitive" } } },
            { customer: { phone: { contains: norm } } },
          ],
        },
        select: {
          id: true, quoteNumber: true, onDeliveryBoard: true, deliveryDate: true,
          total: true, customer: { select: { name: true, phone: true, phoneCode: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 12,
      });
      return NextResponse.json({
        results: results.map((r) => ({
          id: r.id, quoteNumber: r.quoteNumber, onDeliveryBoard: r.onDeliveryBoard,
          customerName: r.customer?.name || "", phone: r.customer?.phone || "",
          phoneCode: r.customer?.phoneCode || "", total: r.total,
          deliveryDate: r.deliveryDate ? r.deliveryDate.toISOString() : null,
        })),
      });
    }

    // Board mode: entries for the given month (YYYY-MM), plus any board entries
    // that don't have a date yet (so they never silently disappear).
    const month = searchParams.get("month") || "";
    const m = /^(\d{4})-(\d{2})$/.exec(month);
    const now = new Date();
    const year = m ? parseInt(m[1], 10) : now.getFullYear();
    const mon = m ? parseInt(m[2], 10) - 1 : now.getMonth();
    const start = new Date(year, mon, 1);
    const end = new Date(year, mon + 1, 1);
    // Reach ~2 weeks back so a multi-day delivery that STARTED late last month
    // but spans into this month is fetched too; the client places it on the
    // covered days only.
    const spanStart = new Date(year, mon, 1 - 14);

    const rows = await prisma.quotation.findMany({
      where: {
        onDeliveryBoard: true,
        OR: [
          { boardDate: { gte: spanStart, lt: end } },
          { boardDate: null },
        ],
      },
      include: {
        customer: { select: { name: true, phone: true, phoneCode: true, governorate: true, wilayat: true, address: true } },
        payments: { select: { amount: true } },
        _count: { select: { items: true } },
      },
      orderBy: [{ boardDate: "asc" }, { boardTime: "asc" }],
      take: 400,
    });

    applyQuoteLocations(rows);
    const locale = await getLocale();
    const entries = rows.map((r) => entryShape(r, locale));
    return NextResponse.json({
      canEdit,
      editorId,
      month: `${year}-${String(mon + 1).padStart(2, "0")}`,
      scheduled: entries.filter((e) => e.deliveryDate),
      unscheduled: entries.filter((e) => !e.deliveryDate),
    });
  } catch (e) {
    console.error("API error [/api/delivery-board]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
