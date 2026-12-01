import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";

// Supplier-accounts summary: every supplier with what we've been billed, what we
// paid, and the outstanding balance — plus the grand total we still owe.
export async function GET() {
  const session = await getAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as { id: string; role: string };
  if (!(await userCan(user.role, "purchasing"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const [suppliers, invAgg, payAgg] = await Promise.all([
      prisma.supplier.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }], take: 1000 }),
      prisma.supplierInvoice.groupBy({ by: ["supplierId"], _sum: { amount: true } }),
      prisma.supplierPayment.groupBy({ by: ["supplierId"], _sum: { amount: true } }),
    ]);
    const invMap = new Map(invAgg.map((r) => [r.supplierId, r._sum.amount || 0]));
    const payMap = new Map(payAgg.map((r) => [r.supplierId, r._sum.amount || 0]));
    const round = (n: number) => Math.round(n * 1000) / 1000;

    let totalOutstanding = 0;
    const rows = suppliers.map((s) => {
      const totalInvoiced = round(invMap.get(s.id) || 0);
      const totalPaid = round(payMap.get(s.id) || 0);
      const balance = round(totalInvoiced - totalPaid);
      totalOutstanding += balance;
      return { ...s, totalInvoiced, totalPaid, balance };
    });
    return NextResponse.json({ suppliers: rows, totalOutstanding: round(totalOutstanding) });
  } catch (e) {
    console.error("API error [/api/supplier-accounts]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
