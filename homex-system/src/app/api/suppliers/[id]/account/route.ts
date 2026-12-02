import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { tmsg } from "@/lib/i18n-server";

// One supplier's running account: invoices (we owe +) and payments (-) merged in
// date order, each with a running balance, plus the totals.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as { id: string; role: string };
  if (!(await userCan(user.role, "purchasing"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { id } = await params;
    const supplier = await prisma.supplier.findUnique({ where: { id } });
    if (!supplier) return NextResponse.json({ error: await tmsg("المورد غير موجود") }, { status: 404 });

    const [invoices, payments] = await Promise.all([
      prisma.supplierInvoice.findMany({ where: { supplierId: id } }),
      prisma.supplierPayment.findMany({ where: { supplierId: id } }),
    ]);

    type Entry = { id: string; kind: "invoice" | "payment"; date: string; amount: number; label: string; note: string | null; running: number };
    const raw = [
      ...invoices.map((i) => ({ id: i.id, kind: "invoice" as const, date: i.date, amount: i.amount, label: i.invoiceNo || "", note: i.note, items: i.items })),
      ...payments.map((p) => ({ id: p.id, kind: "payment" as const, date: p.date, amount: -p.amount, label: p.method || "", note: p.note, items: null as string | null })),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());

    let running = 0;
    const round = (n: number) => Math.round(n * 1000) / 1000;
    const entries: (Entry & { items: string | null })[] = raw.map((e) => {
      running = round(running + e.amount);
      return { id: e.id, kind: e.kind, date: e.date.toISOString(), amount: e.amount, label: e.label, note: e.note, items: e.items, running };
    });

    const totalInvoiced = round(invoices.reduce((s, i) => s + i.amount, 0));
    const totalPaid = round(payments.reduce((s, p) => s + p.amount, 0));
    return NextResponse.json({
      supplier,
      entries: entries.reverse(), // newest first for display
      totalInvoiced,
      totalPaid,
      balance: round(totalInvoiced - totalPaid),
    });
  } catch (e) {
    console.error("API error [/api/suppliers/[id]/account]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
