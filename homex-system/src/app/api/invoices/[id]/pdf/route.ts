import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { ownScopedOnly } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { pdfToolbar } from "@/lib/pdf-shell";
import {
  loadBrand, esc, iconLines, brandCss, watermarkHtml, letterheadHtml,
  footerHtml, printDateStr, makeQr,
} from "@/lib/pdf-brand";
import { spreadAdditionalFee } from "@/lib/quote-calc";
import { translateItemDesc } from "@/lib/item-desc-i18n";
import { govLabel, wilayatLabel } from "@/lib/oman-locations-i18n";
import { getLocale } from "@/lib/i18n-server";

// GCC/ZATCA-style TLV field: tag + length + UTF-8 value.
function tlv(tag: number, value: string): Buffer {
  const val = Buffer.from(value, "utf8");
  return Buffer.concat([Buffer.from([tag]), Buffer.from([val.length]), val]);
}

// Official tax invoice — same premium brand identity as the quotation
// (Cairo + Montserrat, Iridium + sage, letterhead / watermark / footer),
// with the payment summary and the ZATCA tax QR.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = session.user as any;
    const { id } = await params;
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        quotation: {
          include: {
            customer: true,
            employee: { select: { name: true } },
            items: { include: { category: true }, orderBy: { sortOrder: "asc" } },
            payments: { orderBy: { paidAt: "desc" } },
          },
        },
        issuer: { select: { name: true } },
      },
    });

    if (!invoice) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // A sales rep may only access invoices for their own quotations (IDOR guard).
    if ((await ownScopedOnly(user.role)) && invoice.quotation.employeeId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const q = invoice.quotation;
    const locale = await getLocale();
    const en = locale === "en";
    const D = (ar: string, enText: string) => (en ? enText : ar);
    const b = await loadBrand(locale);

    // Tax-invoice QR (seller, VAT no., timestamp, total, VAT) — TLV/base64.
    const tlvData = Buffer.concat([
      tlv(1, b.companyName),
      tlv(2, b.companyVat),
      tlv(3, new Date(invoice.issuedAt).toISOString()),
      tlv(4, q.total.toFixed(3)),
      tlv(5, q.vatAmount.toFixed(3)),
    ]).toString("base64");
    const qrTax = await makeQr(tlvData);

    const fmtCur = (n: number) => n.toFixed(3);
    const fmtDate = (d: Date | string) => new Date(d).toLocaleDateString(en ? "en-GB" : "ar-OM", { year: "numeric", month: "long", day: "numeric" });
    const totalPaid = q.payments.reduce((sum, p) => sum + p.amount, 0);
    const remaining = q.total - totalPaid;
    const fullyPaid = remaining <= 0.0005;

    // Fold the hidden additional fee invisibly into line prices + subtotal so the
    // invoice stays consistent (Σ items = subtotal) with no visible fee line.
    const { items: displayItems, subtotal: displaySubtotal } = q.additionalFee > 0
      ? spreadAdditionalFee(q.items, q.additionalFee, q.vatRate)
      : { items: q.items, subtotal: q.subtotal };

    const itemRows = displayItems.map((item, i) => `
      <tr>
        <td class="c-idx">${i + 1}</td>
        <td class="c-desc">${esc(translateItemDesc(item.description, locale))}</td>
        <td class="c-qty">${item.quantity}</td>
        <td class="c-num">${fmtCur(item.unitPrice)}</td>
        <td class="c-num c-strong">${fmtCur(item.lineTotal)}</td>
      </tr>`).join("");

    const badge = fullyPaid
      ? `<div class="badge paid">${D("مدفوعة ✓", "Paid ✓")}</div>`
      : (totalPaid > 0 ? `<div class="badge due">${D("مدفوعة جزئياً", "Partially paid")}</div>` : `<div class="badge due">${D("غير مدفوعة", "Unpaid")}</div>`);

    const html = `<!DOCTYPE html>
<html dir="${en ? "ltr" : "rtl"}" lang="${locale}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${D("فاتورة ضريبية", "Tax invoice")} - ${esc(invoice.invoiceNumber)}</title>
${brandCss()}
</head>
<body>
${pdfToolbar(`/quotations/${q.id}`)}
<div class="page">
  ${watermarkHtml(b)}

  ${letterheadHtml(b, D("فاتورة ضريبية", "Tax invoice"), invoice.invoiceNumber, badge)}

  <!-- META -->
  <div class="meta">
    <div class="meta-col">
      <div class="meta-k">${D("من", "From")}</div>
      <div class="meta-name">${esc(b.companyName)}</div>
      ${b.companyAddress ? `<div class="meta-line">${esc(b.companyAddress)}</div>` : ""}
      ${b.companyPhone ? `<div class="meta-line num">${esc(b.companyPhone)}</div>` : ""}
      ${b.companyVat ? `<div class="meta-line">${D("الرقم الضريبي", "VAT number")}: ${esc(b.companyVat)}</div>` : ""}
    </div>
    <div class="meta-col right">
      <div class="meta-k">${D("إلى العميل", "To customer")}</div>
      <div class="meta-name">${esc(q.customer.name)}</div>
      <div class="meta-line num">${esc(q.customer.phoneCode)} ${esc(q.customer.phone)}</div>
      <div class="meta-line">${esc(govLabel(q.customer.governorate, locale))} – ${esc(wilayatLabel(q.customer.wilayat, locale))}</div>
      ${q.customer.address ? `<div class="meta-line">${esc(q.customer.address)}</div>` : ""}
    </div>
  </div>

  <!-- FACTS -->
  <div class="facts">
    <div class="fact"><div class="k">${D("تاريخ الإصدار", "Issue date")}</div><div class="v">${fmtDate(invoice.issuedAt)}</div></div>
    <div class="fact"><div class="k">${D("رقم العرض", "Quote number")}</div><div class="v num">${esc(q.quoteNumber)}</div></div>
    ${invoice.issuer?.name ? `<div class="fact"><div class="k">${D("أصدرها", "Issued by")}</div><div class="v">${esc(invoice.issuer.name)}</div></div>` : ""}
  </div>

  <!-- ITEMS -->
  <div class="sec"><span class="bar"></span><span class="ic">${iconLines}</span><h2>${D("تفاصيل البنود", "Item details")}</h2><span class="rule"></span></div>
  <table class="items">
    <thead><tr>
      <th class="ta-c" style="width:38px">${D("م", "#")}</th><th>${D("الوصف", "Description")}</th>
      <th class="ta-c" style="width:64px">${D("الكمية", "Qty")}</th>
      <th class="ta-c" style="width:120px">${D("سعر الوحدة (ر.ع)", "Unit price (OMR)")}</th>
      <th class="ta-c" style="width:120px">${D("الإجمالي (ر.ع)", "Total (OMR)")}</th>
    </tr></thead>
    <tbody>${itemRows}</tbody>
  </table>

  <!-- TOTALS: tax QR on the right, totals card on the left -->
  <div class="totals">
    ${qrTax ? `<div class="totals-qr">
      <div class="tq"><img src="${qrTax}" alt="Tax QR" /><div class="cap"><b>${D("فاتورة ضريبية", "Tax invoice")}</b><br/>${D("امسح للتحقق", "Scan to verify")}</div></div>
    </div>` : ""}
    <div class="totals-card">
      <div class="tt sub"><span class="l">${D("الإجمالي الفرعي", "Subtotal")}</span><span class="v">${fmtCur(displaySubtotal)} <span style="color:var(--muted);font-weight:600">${D("ر.ع", "OMR")}</span></span></div>
      ${q.discountAmount > 0 ? `<div class="tt"><span class="l">${D("الخصم", "Discount")}</span><span class="v" style="color:#a4442f">− ${fmtCur(q.discountAmount)}</span></div>
      <div class="tt"><span class="l">${D("الصافي بعد الخصم", "Net after discount")}</span><span class="v">${fmtCur(displaySubtotal - q.discountAmount)}</span></div>` : ""}
      <div class="tt"><span class="l">${D("ضريبة القيمة المضافة", "VAT")} ${(q.vatRate * 100).toFixed(0)}%</span><span class="v">${fmtCur(q.vatAmount)}</span></div>
      <div class="tt grand"><span class="l">${D("المبلغ الإجمالي", "Grand total")}</span><span class="v">${fmtCur(q.total)} ${D("ر.ع", "OMR")}</span></div>
    </div>
  </div>

  <!-- PAYMENT STATUS -->
  <div class="paybar">
    <div class="paybox total"><div class="l">${D("إجمالي الفاتورة", "Invoice total")}</div><div class="n">${fmtCur(q.total)} <span class="u">${D("ر.ع", "OMR")}</span></div></div>
    <div class="paybox paid"><div class="l">${D("المدفوع", "Paid")}</div><div class="n">${fmtCur(totalPaid)} <span class="u">${D("ر.ع", "OMR")}</span></div></div>
    <div class="paybox ${remaining > 0 ? "due" : "paid"}"><div class="l">${D("المتبقّي", "Remaining")}</div><div class="n">${fmtCur(Math.max(remaining, 0))} <span class="u">${D("ر.ع", "OMR")}</span></div></div>
  </div>

  <div class="note">${D(`هذه فاتورة ضريبية رسمية صادرة عن ${esc(b.companyName)}. يُرجى الاحتفاظ بها للمراجعة. رمز الاستجابة السريعة أعلاه يتضمن بيانات الفاتورة الضريبية.`, `This is an official tax invoice issued by ${esc(b.companyName)}. Please keep it for your records. The QR code above contains the tax invoice data.`)}</div>

  ${await footerHtml(b, printDateStr(), locale)}
</div>
</body>
</html>`;

    return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  } catch (e) {
    console.error("API error [/api/invoices/[id]/pdf]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
