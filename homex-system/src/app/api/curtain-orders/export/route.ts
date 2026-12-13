import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { roundMoney } from "@/lib/utils";
import { curtainCountFromDesc } from "@/lib/order-rules";
import { getLocale } from "@/lib/i18n-server";
import { govLabel, wilayatLabel } from "@/lib/oman-locations-i18n";
import { displayName } from "@/lib/translit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, string]> = {
  placed: ["تم الطلب", "Placed"], awaiting: ["بإنتظار التصنيع", "Awaiting"], manufacturing: ["قيد التصنيع", "Manufacturing"],
  completed: ["مكتمل", "Completed"], ready: ["جاهز للتوصيل", "Ready"], delivered: ["تم التوصيل", "Delivered"],
};

type Row = {
  name: string; date: Date | null; phone: string; place: string; bill: string;
  our: number; outside: number; diff: number; manufacturer: string; count: number; status: string;
};

// Export the curtain-order sheet as Excel (both linked + standalone rows).
export async function GET(_req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const locale = await getLocale();
    const en = locale === "en";
    const D = (ar: string, e: string) => (en ? e : ar);
    const rtl = !en;
    const dloc = en ? "en-GB" : "ar-OM";
    const nm = (s: string | null | undefined) => displayName(s || "", locale);
    const placeOf = (gov?: string | null, wil?: string | null, fallback?: string | null) =>
      [govLabel(gov || "", locale), wilayatLabel(wil || "", locale)].filter(Boolean).join(" – ") || fallback || "";

    const quotes = await prisma.quotation.findMany({
      where: { status: { not: "declined" }, items: { some: { categoryId: "curtains" } } },
      include: {
        customer: { select: { name: true, phone: true, phoneCode: true, governorate: true, wilayat: true } },
        items: { where: { categoryId: "curtains" }, select: { description: true, lineTotal: true } },
        curtainOrder: true,
      },
      take: 1000,
    });

    const rows: Row[] = quotes.map((q) => {
      const curtainTotal = roundMoney(q.items.reduce((s, it) => s + (it.lineTotal || 0), 0));
      const co = q.curtainOrder;
      const our = co?.ourPrice != null ? co.ourPrice : curtainTotal;
      const outside = co?.outsidePrice ?? 0;
      return {
        name: nm(q.customer?.name),
        date: q.deliveryDate ? new Date(q.deliveryDate) : null,
        phone: q.customer?.phone ? `${q.customer.phoneCode || ""}${q.customer.phone}` : "",
        place: placeOf(q.customer?.governorate, q.customer?.wilayat, q.deliveryLocation),
        bill: co?.advanceBillNo || "",
        our: roundMoney(our), outside: roundMoney(outside), diff: roundMoney(our - outside),
        manufacturer: co?.manufacturer || "",
        count: q.items.reduce((s, it) => s + curtainCountFromDesc(it.description), 0),
        status: co?.workStatus || "placed",
      };
    });

    const standaloneRows = await prisma.curtainOrder.findMany({ where: { quotationId: null }, take: 1000 });
    for (const co of standaloneRows) {
      const our = co.ourPrice ?? 0, outside = co.outsidePrice ?? 0;
      rows.push({
        name: nm(co.custName), date: co.deliveryDate ? new Date(co.deliveryDate) : null,
        phone: co.custPhone ? `${co.custPhoneCode || ""}${co.custPhone}` : "",
        place: co.place || "", bill: co.advanceBillNo || "",
        our: roundMoney(our), outside: roundMoney(outside), diff: roundMoney(our - outside),
        manufacturer: co.manufacturer || "", count: co.curtainCount ?? 0, status: co.workStatus || "placed",
      });
    }

    rows.sort((a, b) => {
      if (a.date && b.date) return a.date.getTime() - b.date.getTime();
      if (a.date) return -1; if (b.date) return 1; return 0;
    });

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(D("طلبات الستائر", "Curtain orders"), { views: [{ rightToLeft: rtl }] });
    ws.columns = [
      { header: D("م", "#"), key: "no", width: 6 },
      { header: D("الاسم", "Name"), key: "name", width: 24 },
      { header: D("تاريخ التوصيل", "Delivery date"), key: "date", width: 14 },
      { header: D("الهاتف", "Phone"), key: "phone", width: 16 },
      { header: D("المكان", "Place"), key: "place", width: 18 },
      { header: D("عدد الستائر", "Curtains"), key: "count", width: 10 },
      { header: D("رقم السند", "Bill no."), key: "bill", width: 12 },
      { header: D("سعرنا", "Our price"), key: "our", width: 12 },
      { header: D("سعر المورّد", "Supplier price"), key: "outside", width: 13 },
      { header: D("الفارق", "Margin"), key: "diff", width: 12 },
      { header: D("حالة العمل", "Status"), key: "status", width: 16 },
    ];
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF6F7E62" } };

    let totalOur = 0, totalOut = 0, totalDiff = 0, totalCount = 0;
    rows.forEach((r, i) => {
      ws.addRow({
        no: i + 1, name: r.name, date: r.date ? r.date.toLocaleDateString(dloc) : "",
        phone: r.phone, place: r.place, count: r.count || "", bill: r.bill,
        our: r.our || 0, outside: r.outside || 0, diff: r.diff || 0,
        status: STATUS[r.status]?.[en ? 1 : 0] || r.status,
      });
      totalOur += r.our; totalOut += r.outside; totalDiff += r.diff; totalCount += r.count;
    });

    const totalRow = ws.addRow({ name: D("الإجمالي", "Total"), count: totalCount, our: roundMoney(totalOur), outside: roundMoney(totalOut), diff: roundMoney(totalDiff) });
    totalRow.font = { bold: true };
    totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } };
    ["our", "outside", "diff"].forEach((k) => { ws.getColumn(k).numFmt = "0.000"; });

    const buf = await wb.xlsx.writeBuffer();
    const fname = `curtain-orders-${new Date().toISOString().slice(0, 10)}.xlsx`;
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fname}"`,
      },
    });
  } catch (e) {
    console.error("API error [/api/curtain-orders/export]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
