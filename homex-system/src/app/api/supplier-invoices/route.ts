import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { logAction } from "@/lib/audit";
import { tmsg } from "@/lib/i18n-server";

// Accounts-payable — purchase invoices (what a supplier billed us). Independent
// of the materials-expense / profit flow.
async function guard() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const user = session.user as { id: string; role: string };
  if (!(await userCan(user.role, "purchasing"))) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user };
}

const num = (v: unknown) => {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : NaN;
};

export async function GET(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  try {
    const supplierId = req.nextUrl.searchParams.get("supplierId") || undefined;
    const invoices = await prisma.supplierInvoice.findMany({
      where: supplierId ? { supplierId } : {},
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 1000,
      include: { supplier: { select: { id: true, name: true } } },
    });
    return NextResponse.json(invoices);
  } catch (e) {
    console.error("API error [/api/supplier-invoices]:", e);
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

    // Optional detailed line items; when present the total is their sum unless an
    // explicit amount is given.
    let items: string | null = null;
    let linesTotal = 0;
    if (Array.isArray(body.items) && body.items.length) {
      const clean = body.items
        .filter((x: any) => x && (x.name || x.qty || x.unitCost))
        .map((x: any) => {
          const qty = num(x.qty) || 0;
          const unitCost = num(x.unitCost) || 0;
          const total = Math.round(qty * unitCost * 1000) / 1000;
          linesTotal += total;
          return { name: String(x.name || "").slice(0, 120), qty, unit: String(x.unit || "piece"), unitCost, total };
        });
      if (clean.length) items = JSON.stringify(clean);
    }

    const amountRaw = num(body.amount);
    const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : linesTotal;
    if (!(amount > 0)) return NextResponse.json({ error: await tmsg("أدخل مبلغ الفاتورة أو أصنافها") }, { status: 400 });

    const date = body.date ? new Date(body.date) : new Date();
    const invoice = await prisma.supplierInvoice.create({
      data: {
        supplierId,
        invoiceNo: typeof body.invoiceNo === "string" && body.invoiceNo.trim() ? body.invoiceNo.trim().slice(0, 60) : null,
        date: isNaN(date.getTime()) ? new Date() : date,
        amount: Math.round(amount * 1000) / 1000,
        items,
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
        createdBy: g.user.id,
      },
    });
    await logAction(g.user.id, "create", "supplier_invoice", invoice.id, JSON.stringify({ supplierId, amount: invoice.amount }));
    return NextResponse.json(invoice, { status: 201 });
  } catch (e) {
    console.error("API error [/api/supplier-invoices]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
