import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { logAction } from "@/lib/audit";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as { id: string; role: string };
  if (!(await userCan(user.role, "purchasing"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { id } = await params;
    await prisma.supplierPayment.delete({ where: { id } });
    await logAction(user.id, "delete", "supplier_payment", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("API error [/api/supplier-payments/[id]]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
