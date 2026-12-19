import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { roundMoney } from "@/lib/utils";
import { getLocale } from "@/lib/i18n-server";
import { govLabel, wilayatLabel } from "@/lib/oman-locations-i18n";
import { displayName } from "@/lib/translit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, string]> = {
  booked: ["محجوز", "Booked"], contacted: ["تم التواصل للحجز", "Contacted"],
  delivered: ["تم التوصيل", "Delivered"], notified: ["تم إبلاغه", "Notified"],
};

// Monthly delivery board exported as an Excel sheet (one row per delivery).
export async function GET(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const m = /^(\d{4})-(\d{2})$/.exec(searchParams.get("month") || "");
    const now = new Date();
    const year = m ? parseInt(m[1], 10) : now.getFullYear();
    const mon = m ? parseInt(m[2], 10) - 1 : now.getMonth();
    const start = new Date(year, mon, 1);
    const end = new Date(year, mon + 1, 1);

    const rows = await prisma.quotation.findMany({
      where: { onDeliveryBoard: true, boardDate: { gte: start, lt: end } },
      include: {
        customer: { select: { name: true, phone: true, phoneCode: true, governorate: true, wilayat: true } },
        payments: { select: { amount: true } },
      },
      orderBy: [{ boardDate: "asc" }, { boardTime: "asc" }],
      take: 500,
    });

    const locale = await getLocale();
    const en = locale === "en";
    const D = (ar: string, e: string) => (en ? e : ar);

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(D("التوصيلات", "Deliveries"), { views: [{ rightToLeft: !en }] });
    ws.columns = [
      { header: D("اليوم", "Day"), key: "day", width: 12 },
      { header: D("التاريخ", "Date"), key: "date", width: 12 },
      { header: D("العميل", "Customer"), key: "customer", width: 22 },
      { header: D("المنطقة", "Region"), key: "region", width: 18 },
      { header: D("رقم الكوتيشن", "Quote no."), key: "number", width: 16 },
      { header: D("الهاتف", "Phone"), key: "phone", width: 16 },
      { header: D("الوقت", "Time"), key: "time", width: 10 },
      { header: D("المبلغ", "Amount"), key: "total", width: 12 },
      { header: D("المدفوع", "Paid"), key: "paid", width: 12 },
      { header: D("المتبقّي", "Remaining"), key: "remaining", width: 12 },
      { header: D("الدفع", "Payment"), key: "pay", width: 12 },
      { header: D("الحالة", "Status"), key: "status", width: 16 },
      { header: D("ملاحظات", "Notes"), key: "notes", width: 28 },
    ];
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3D3D3D" } };

    for (const q of rows) {
      const d = (q.boardDate ?? q.deliveryDate) ? new Date((q.boardDate ?? q.deliveryDate) as Date) : null;
      const paid = roundMoney((q.payments || []).reduce((s, p) => s + p.amount, 0));
      const remaining = roundMoney(Math.max(q.total - paid, 0));
      const payLabel = q.total > 0 && paid >= q.total - 0.0005 ? D("مدفوع", "Paid") : paid > 0 ? D("مدفوع جزئياً", "Partial") : D("غير مدفوع", "Unpaid");
      ws.addRow({
        day: d ? d.toLocaleDateString(en ? "en-GB" : "ar", { weekday: "long" }) : "",
        date: d ? `${d.getDate()}/${d.getMonth() + 1}` : "",
        customer: displayName(q.customer?.name || "", locale),
        region: (q.boardLocation ?? q.deliveryLocation) || [govLabel(q.customer?.governorate || "", locale), wilayatLabel(q.customer?.wilayat || "", locale)].filter(Boolean).join(" – "),
        number: q.quoteNumber,
        phone: `${q.customer?.phoneCode || ""} ${q.customer?.phone || ""}`.trim(),
        time: (q.boardTime ?? q.deliveryTime) || "",
        total: q.total,
        paid,
        remaining,
        pay: payLabel,
        status: q.deliveryStatus ? (STATUS[q.deliveryStatus]?.[en ? 1 : 0] || q.deliveryStatus) : "",
        notes: (q.boardNotes ?? q.workNotes) || "",
      });
    }
    ws.eachRow((row) => row.eachCell((cell) => { cell.alignment = { horizontal: "center", vertical: "middle" }; cell.border = { bottom: { style: "thin", color: { argb: "FFDDDDDD" } } }; }));

    const buf = await wb.xlsx.writeBuffer();
    const name = `delivery-${year}-${String(mon + 1).padStart(2, "0")}.xlsx`;
    return new NextResponse(Buffer.from(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("API error [/api/delivery-board/export]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
