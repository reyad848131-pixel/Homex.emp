import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify, notifyAdmins } from "@/lib/notifications";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { tmsg } from "@/lib/i18n-server";

// Public (token-gated, no login) customer decision on a shared quotation.
// Only quotes that are still open can be accepted/declined by the customer.
const ACTIONABLE = ["pending", "approved", "sent", "revised", "draft"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;

    // Throttle repeated hits on the same token from the same client.
    if (!rateLimit(`quote-decision:${clientIp(req)}:${token}`, 10, 60_000)) {
      return NextResponse.json({ error: await tmsg("محاولات كثيرة، حاول لاحقاً") }, { status: 429 });
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action === "accept" ? "accept" : body.action === "reject" ? "reject" : null;
    if (!action) return NextResponse.json({ error: "Invalid action" }, { status: 400 });

    // Accepting requires a signed contract: the signer's name + a drawn
    // signature (base64 PNG, size-capped to reject junk/oversized payloads).
    let signerName: string | null = null;
    let signatureData: string | null = null;
    if (action === "accept") {
      const nm = typeof body.signerName === "string" ? body.signerName.trim() : "";
      const sig = typeof body.signatureData === "string" ? body.signatureData : "";
      if (!nm) return NextResponse.json({ error: await tmsg("الاسم مطلوب") }, { status: 400 });
      if (!sig.startsWith("data:image/png;base64,") || sig.length > 600_000) {
        return NextResponse.json({ error: await tmsg("التوقيع غير صالح") }, { status: 400 });
      }
      signerName = nm;
      signatureData = sig;
    }

    const quotation = await prisma.quotation.findFirst({
      where: { publicToken: token },
      select: { id: true, quoteNumber: true, status: true, employeeId: true },
    });
    if (!quotation) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (!ACTIONABLE.includes(quotation.status)) {
      // Already decided / invoiced — report the current state, don't change it.
      return NextResponse.json({ ok: false, status: quotation.status, code: "closed" }, { status: 409 });
    }

    const newStatus = action === "accept" ? "accepted" : "declined";
    const comment = action === "accept" ? "قبول وتوقيع من العميل عبر الرابط" : "رفض من العميل عبر الرابط";

    await prisma.quotation.update({
      where: { id: quotation.id },
      data: {
        status: newStatus,
        statusComment: comment,
        ...(action === "accept"
          ? { signerName, signatureData, signedAt: new Date(), signerIp: clientIp(req) }
          : {}),
      },
    });

    const link = `/quotations/${quotation.id}`;
    if (action === "accept") {
      await notify(quotation.employeeId, "قبل العميل العرض ✅", `وافق العميل على عرض السعر ${quotation.quoteNumber}`, "success", link).catch(() => {});
      await notifyAdmins("عرض مقبول من العميل", `تم قبول عرض السعر ${quotation.quoteNumber} من العميل عبر الرابط`, "success", link).catch(() => {});
    } else {
      await notify(quotation.employeeId, "رفض العميل العرض", `اعتذر العميل عن عرض السعر ${quotation.quoteNumber}`, "warning", link).catch(() => {});
    }

    return NextResponse.json({ ok: true, status: newStatus });
  } catch (e) {
    console.error("API error [/api/public/quote/[token]]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
