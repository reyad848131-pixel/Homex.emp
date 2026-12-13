import ExcelJS from "exceljs";
import { prisma } from "./prisma";
import { roundMoney } from "./utils";
import type { Locale } from "./i18n-server";
import { govLabel } from "./oman-locations-i18n";
import { displayName } from "./translit";

// Bilingual labels so the whole workbook follows the user's chosen language
// (English for the accountant), exactly like the PDF documents.
const STATUS: Record<string, [string, string]> = {
  draft: ["مسودة", "Draft"], pending: ["قيد المراجعة", "Pending"], approved: ["معتمد", "Approved"],
  sent: ["مرسل", "Sent"], accepted: ["مقبول", "Accepted"], revised: ["معاد للتعديل", "Revised"],
  declined: ["مرفوض", "Declined"], cancelled: ["ملغي", "Cancelled"],
};
const METHOD: Record<string, [string, string]> = {
  cash: ["نقداً", "Cash"], bank_transfer: ["تحويل بنكي", "Bank transfer"], cheque: ["شيك", "Cheque"], card: ["بطاقة", "Card"],
};

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F3B38" } };

function styleHeader(ws: ExcelJS.Worksheet, rtl: boolean) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  row.fill = HEADER_FILL;
  row.alignment = { vertical: "middle", horizontal: "center" };
  row.height = 22;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
  ws.views = [{ rightToLeft: rtl, state: "frozen", ySplit: 1 }];
}

/**
 * Builds a styled multi-sheet Excel workbook (summary, quotations, customers,
 * payments). Headers and values follow `locale`; Arabic names are transliterated
 * to Latin in English, and the sheets flow RTL only in Arabic.
 */
export async function buildExportWorkbook(locale: Locale = "ar"): Promise<Buffer> {
  const en = locale === "en";
  const D = (ar: string, e: string) => (en ? e : ar);
  const rtl = !en;
  const dloc = en ? "en-GB" : "ar-OM";
  const nm = (s: string | null | undefined) => displayName(s || "", locale);

  const [quotations, customers, payments] = await Promise.all([
    prisma.quotation.findMany({
      include: { customer: true, employee: { select: { name: true } }, _count: { select: { items: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.customer.findMany({
      include: { _count: { select: { quotations: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findMany({
      where: { quotation: { deletedAt: null } },
      include: { quotation: { select: { quoteNumber: true, customer: { select: { name: true } } } }, recorder: { select: { name: true } } },
      orderBy: { paidAt: "desc" },
    }),
  ]);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Homex";
  wb.created = new Date();
  const money = "0.000";

  const approved = quotations.filter((q) => q.status === "approved");
  const totalApproved = roundMoney(approved.reduce((s, q) => s + q.total, 0));
  const totalCollected = roundMoney(payments.reduce((s, p) => s + p.amount, 0));
  const sum = wb.addWorksheet(D("ملخّص", "Summary"), { views: [{ rightToLeft: rtl }] });
  sum.columns = [{ width: 28 }, { width: 20 }];
  sum.addRows([
    [D("الملخّص العام", "Overview"), ""],
    [D("إجمالي العروض", "Total quotations"), quotations.length],
    [D("العملاء", "Customers"), customers.length],
    [D("العروض المعتمدة", "Approved quotations"), approved.length],
    [D("قيمة العروض المعتمدة", "Approved value"), totalApproved],
    [D("إجمالي المحصّل", "Total collected"), totalCollected],
    [D("المتبقّي للتحصيل", "Outstanding"), roundMoney(Math.max(totalApproved - totalCollected, 0))],
    [D("تاريخ التصدير", "Exported on"), new Date().toLocaleString(dloc)],
  ]);
  sum.getRow(1).font = { bold: true, size: 14, color: { argb: "FF2F3B38" } };
  sum.getColumn(1).font = { bold: true };
  [5, 6, 7].forEach((r) => (sum.getCell(`B${r}`).numFmt = money));

  const qs = wb.addWorksheet(D("العروض", "Quotations"));
  qs.columns = [
    { header: D("رقم العرض", "Quote no."), key: "no", width: 16 },
    { header: D("العميل", "Customer"), key: "cust", width: 22 },
    { header: D("الهاتف", "Phone"), key: "phone", width: 16 },
    { header: D("المحافظة", "Governorate"), key: "gov", width: 16 },
    { header: D("الموظف", "Employee"), key: "emp", width: 16 },
    { header: D("الحالة", "Status"), key: "status", width: 14 },
    { header: D("المجموع الفرعي", "Subtotal"), key: "subtotal", width: 15, style: { numFmt: money } },
    { header: D("الضريبة", "VAT"), key: "vat", width: 12, style: { numFmt: money } },
    { header: D("الإجمالي", "Total"), key: "total", width: 14, style: { numFmt: money } },
    { header: D("الدفعة المقدمة", "Advance"), key: "advance", width: 14, style: { numFmt: money } },
    { header: D("عدد البنود", "Items"), key: "items", width: 11 },
    { header: D("التاريخ", "Date"), key: "date", width: 14 },
  ];
  quotations.forEach((q) => qs.addRow({
    no: q.quoteNumber, cust: nm(q.customer.name), phone: `${q.customer.phoneCode}${q.customer.phone}`,
    gov: govLabel(q.customer.governorate, locale), emp: nm(q.employee.name), status: STATUS[q.status]?.[en ? 1 : 0] || q.status,
    subtotal: q.subtotal, vat: q.vatAmount, total: q.total, advance: q.advanceAmount,
    items: q._count.items, date: new Date(q.createdAt).toLocaleDateString(dloc),
  }));
  styleHeader(qs, rtl);

  const cs = wb.addWorksheet(D("العملاء", "Customers"));
  cs.columns = [
    { header: D("الاسم", "Name"), key: "name", width: 22 },
    { header: D("الهاتف", "Phone"), key: "phone", width: 16 },
    { header: D("المحافظة", "Governorate"), key: "gov", width: 16 },
    { header: D("الولاية", "Wilayat"), key: "wil", width: 16 },
    { header: D("العنوان", "Address"), key: "addr", width: 24 },
    { header: D("عدد العروض", "Quotations"), key: "count", width: 12 },
    { header: D("التاريخ", "Date"), key: "date", width: 14 },
  ];
  customers.forEach((c) => cs.addRow({
    name: nm(c.name), phone: `${c.phoneCode}${c.phone}`, gov: govLabel(c.governorate, locale), wil: c.wilayat,
    addr: c.address || "", count: c._count.quotations, date: new Date(c.createdAt).toLocaleDateString(dloc),
  }));
  styleHeader(cs, rtl);

  const ps = wb.addWorksheet(D("الدفعات", "Payments"));
  ps.columns = [
    { header: D("رقم العرض", "Quote no."), key: "no", width: 16 },
    { header: D("العميل", "Customer"), key: "cust", width: 22 },
    { header: D("المبلغ", "Amount"), key: "amount", width: 14, style: { numFmt: money } },
    { header: D("الطريقة", "Method"), key: "method", width: 14 },
    { header: D("المرجع", "Reference"), key: "ref", width: 16 },
    { header: D("المستلِم", "Recorded by"), key: "by", width: 16 },
    { header: D("التاريخ", "Date"), key: "date", width: 14 },
  ];
  payments.forEach((p) => ps.addRow({
    no: p.quotation.quoteNumber, cust: nm(p.quotation.customer.name), amount: p.amount,
    method: METHOD[p.method]?.[en ? 1 : 0] || p.method, ref: p.reference || "", by: nm(p.recorder.name),
    date: new Date(p.paidAt).toLocaleDateString(dloc),
  }));
  styleHeader(ps, rtl);

  return Buffer.from(await wb.xlsx.writeBuffer());
}
