import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { roundMoney } from "@/lib/utils";
import { getLocale } from "@/lib/i18n-server";
import { displayName } from "@/lib/translit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Export every issued tax invoice as Excel — the VAT return workbook. Columns
// show the net (after discount) and VAT so the figures match the compliant
// tax-invoice layout. Requires the invoices permission.
export async function GET(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { role?: string };
    if (!(await userCan(String(user.role || ""), "invoices"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // Optional date window on the invoice issue date.
    const sp = req.nextUrl.searchParams;
    const from = sp.get("from"); const to = sp.get("to");
    const where: { issuedAt?: { gte?: Date; lte?: Date } } = {};
    if (from) where.issuedAt = { ...where.issuedAt, gte: new Date(from) };
    if (to) where.issuedAt = { ...where.issuedAt, lte: new Date(to + "T23:59:59.999Z") };

    const invoices = await prisma.invoice.findMany({
      where,
      include: {
        issuer: { select: { name: true } },
        quotation: { include: { customer: { select: { name: true } } } },
      },
      orderBy: { issuedAt: "desc" },
      take: 5000,
    });

    const locale = await getLocale();
    const en = locale === "en";
    const D = (ar: string, e: string) => (en ? e : ar);
    const dloc = en ? "en-GB" : "ar-OM";
    const nm = (s: string | null | undefined) => displayName(s || "", locale);
    const money = "0.000";

    const wb = new ExcelJS.Workbook();
    wb.creator = "Homex";
    const ws = wb.addWorksheet(D("الفواتير الضريبية", "Tax invoices"), { views: [{ rightToLeft: !en, state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: D("رقم الفاتورة", "Invoice no."), key: "inv", width: 18 },
      { header: D("التاريخ", "Date"), key: "date", width: 14 },
      { header: D("رقم العرض", "Quote no."), key: "quote", width: 16 },
      { header: D("العميل", "Customer"), key: "cust", width: 24 },
      { header: D("المجموع الفرعي", "Subtotal"), key: "subtotal", width: 15, style: { numFmt: money } },
      { header: D("الخصم", "Discount"), key: "discount", width: 13, style: { numFmt: money } },
      { header: D("الصافي", "Net"), key: "net", width: 14, style: { numFmt: money } },
      { header: D("الضريبة", "VAT"), key: "vat", width: 12, style: { numFmt: money } },
      { header: D("الإجمالي", "Total"), key: "total", width: 14, style: { numFmt: money } },
      { header: D("أصدرها", "Issued by"), key: "by", width: 16 },
    ];
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F3B38" } };
    head.alignment = { vertical: "middle", horizontal: "center" };
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

    let tSub = 0, tDis = 0, tNet = 0, tVat = 0, tTot = 0;
    for (const inv of invoices) {
      const q = inv.quotation;
      const net = roundMoney(q.subtotal - q.discountAmount);
      ws.addRow({
        inv: inv.invoiceNumber,
        date: new Date(inv.issuedAt).toLocaleDateString(dloc),
        quote: q.quoteNumber,
        cust: nm(q.customer?.name),
        subtotal: q.subtotal, discount: q.discountAmount, net, vat: q.vatAmount, total: q.total,
        by: nm(inv.issuer?.name),
      });
      tSub += q.subtotal; tDis += q.discountAmount; tNet += net; tVat += q.vatAmount; tTot += q.total;
    }
    const totalRow = ws.addRow({
      cust: D("الإجمالي", "Total"),
      subtotal: roundMoney(tSub), discount: roundMoney(tDis), net: roundMoney(tNet), vat: roundMoney(tVat), total: roundMoney(tTot),
    });
    totalRow.font = { bold: true };
    totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } };

    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="invoices-${new Date().toISOString().slice(0, 10)}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("API error [/api/invoices/export]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
