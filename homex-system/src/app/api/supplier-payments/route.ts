import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { logAction } from "@/lib/audit";
import { tmsg } from "@/lib/i18n-server";

// Accounts-payable — payments we made to a supplier (lowers what we owe).
async function guard() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const user = session.user as { id: string; role: string };
  if (!(await userCan(user.role, "purchasing"))) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user };
}

const PAYMENT_METHODS = ["cash", "bank", "transfer", "cheque"];

export async function GET(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  try {
    const supplierId = req.nextUrl.searchParams.get("supplierId") || undefined;
    const payments = await prisma.supplierPayment.findMany({
      where: supplierId ? { supplierId } : {},
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 1000,
      include: { supplier: { select: { id: true, name: true } } },
    });
    return NextResponse.json(payments);
  } catch (e) {
    console.error("API error [/api/supplier-payments]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  try {
    const body = await req.json();
    const supplierId = String(body.supplierId || "");
    if (!supplierId) return NextResponse.json({ error: await tmsg("المورد مطلوب") }, { status: 400 });
    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
    if (!supplier) return NextResponse.json({ error: await tmsg("المورد غير موجود") }, { status: 404 });

    const amountRaw = typeof body.amount === "string" ? parseFloat(body.amount) : body.amount;
    const amount = Number(amountRaw);
    if (!(Number.isFinite(amount) && amount > 0)) return NextResponse.json({ error: await tmsg("أدخل مبلغًا صحيحًا") }, { status: 400 });

    const date = body.date ? new Date(body.date) : new Date();
    const method = PAYMENT_METHODS.includes(body.method) ? body.method : null;
    const payment = await prisma.supplierPayment.create({
      data: {
        supplierId,
        amount: Math.round(amount * 1000) / 1000,
        date: isNaN(date.getTime()) ? new Date() : date,
        method,
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
        createdBy: g.user.id,
      },
    });
    await logAction(g.user.id, "create", "supplier_payment", payment.id, JSON.stringify({ supplierId, amount: payment.amount }));
    return NextResponse.json(payment, { status: 201 });
  } catch (e) {
    console.error("API error [/api/supplier-payments]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
