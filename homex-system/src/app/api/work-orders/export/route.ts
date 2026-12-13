import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuth } from "@/lib/auth";
import { getWorkOrders } from "@/lib/work-orders-list";
import { canViewFieldOps } from "@/lib/permissions";
import { getLocale } from "@/lib/i18n-server";
import { govLabel, wilayatLabel } from "@/lib/oman-locations-i18n";
import { displayName } from "@/lib/translit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WORK_STATUS: Record<string, [string, string]> = {
  needs_preparation: ["يحتاج طلب", "Needs preparation"], ready_to_execute: ["جاهز للتنفيذ", "Ready to execute"],
  in_progress: ["جاري العمل", "In progress"], ready_for_delivery: ["جاهز", "Ready"], delivered: ["تم التوصيل", "Delivered"],
};
const MATERIAL: Record<string, [string, string]> = {
  not_ordered: ["لم يُطلب", "Not ordered"], ordered: ["مطلوب", "Ordered"], arrived: ["وصل", "Arrived"],
};

export async function GET(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { role?: string };
    if (!(await canViewFieldOps(String(user.role || "")))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const sp = req.nextUrl.searchParams;
    const { quotations } = await getWorkOrders({
      workStatus: sp.get("workStatus"), hasOrange: sp.get("hasOrange") === "true", hasRed: sp.get("hasRed") === "true",
      search: sp.get("search"), customer: sp.get("customer"),
      deliveryFrom: sp.get("deliveryFrom"), deliveryTo: sp.get("deliveryTo"),
      boardFrom: sp.get("boardFrom"), boardTo: sp.get("boardTo"), month: sp.get("month"),
    });

    const locale = await getLocale();
    const en = locale === "en";
    const D = (ar: string, e: string) => (en ? e : ar);
    const dloc = en ? "en-GB" : "ar-OM";
    const nm = (s: string | null | undefined) => displayName(s || "", locale);
    const region = (q: { deliveryLocation?: string | null; customer?: { governorate?: string | null; wilayat?: string | null } | null }) =>
      q.deliveryLocation || [govLabel(q.customer?.governorate || "", locale), wilayatLabel(q.customer?.wilayat || "", locale)].filter(Boolean).join(" – ");

    const wb = new ExcelJS.Workbook();
    wb.creator = "Homex";
    const ws = wb.addWorksheet(D("إدارة الأعمال", "Work orders"), { views: [{ rightToLeft: !en, state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: D("رقم العرض", "Quote no."), key: "no", width: 16 },
      { header: D("العميل", "Customer"), key: "cust", width: 22 },
      { header: D("الهاتف", "Phone"), key: "phone", width: 16 },
      { header: D("المنطقة", "Region"), key: "region", width: 20 },
      { header: D("تاريخ التسليم", "Delivery date"), key: "date", width: 14 },
      { header: D("حالة العمل", "Work status"), key: "status", width: 16 },
      { header: D("الخشب", "Wood"), key: "wood", width: 12 },
      { header: D("القماش", "Fabric"), key: "fabric", width: 12 },
      { header: D("الإجمالي", "Total"), key: "total", width: 14, style: { numFmt: "0.000" } },
      { header: D("ملاحظات", "Notes"), key: "notes", width: 28 },
    ];
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F3B38" } };
    head.alignment = { vertical: "middle", horizontal: "center" };
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

    for (const q of quotations as any[]) {
      ws.addRow({
        no: q.quoteNumber,
        cust: nm(q.customer?.name),
        phone: q.customer?.phone ? `${q.customer.phoneCode || ""}${q.customer.phone}` : "",
        region: region(q),
        date: q.deliveryDate ? new Date(q.deliveryDate).toLocaleDateString(dloc) : "",
        status: q.workStatus ? (WORK_STATUS[q.workStatus]?.[en ? 1 : 0] || q.workStatus) : "",
        wood: MATERIAL[q.woodStatus || "not_ordered"]?.[en ? 1 : 0] || "",
        fabric: MATERIAL[q.fabricStatus || "not_ordered"]?.[en ? 1 : 0] || "",
        total: q.total,
        notes: q.workNotes || "",
      });
    }

    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="work-orders-${new Date().toISOString().slice(0, 10)}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("API error [/api/work-orders/export]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
