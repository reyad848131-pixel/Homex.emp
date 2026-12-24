import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { userCan } from "@/lib/permissions";
import { tmsg } from "@/lib/i18n-server";

// DELETE a payment — used to correct a mistaken or duplicated entry. Requires
// the "payments" permission (managers + accountant). Every deletion is recorded
// in the audit trail so there is a trace of who removed which payment.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role?: string };
    if (!(await userCan(String(user.role || ""), "payments"))) {
      return NextResponse.json({ error: await tmsg("حذف الدفعات يتطلب صلاحية الدفعات"), code: "forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: { quotation: { select: { quoteNumber: true } } },
    });
    if (!payment) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.payment.delete({ where: { id } });
    await logAction(user.id, "delete", "payment", id, `${payment.amount} from ${payment.quotation?.quoteNumber ?? payment.quotationId}`);

    return NextResponse.json({ deleted: true });
  } catch (e) {
    console.error("DELETE /api/payments/[id] error:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
