import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseStore } from "@/lib/store-access";

export const dynamic = "force-dynamic";

// GET: the global movement log across all products.
//   ?type=in|out|count   ?range=today|7|30   (defaults: all types, last 30 days)
export async function GET(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role?: string };
    if (!(await canUseStore(String(user.role || ""), user.id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const sp = req.nextUrl.searchParams;
    const type = sp.get("type");
    const range = sp.get("range") || "7";

    const where: { type?: string; createdAt?: { gte: Date } } = {};
    if (type && ["in", "out", "count"].includes(type)) where.type = type;
    if (range !== "all") {
      const days = range === "today" ? 1 : range === "30" ? 30 : 7;
      const since = new Date();
      if (range === "today") since.setHours(0, 0, 0, 0);
      else since.setDate(since.getDate() - days);
      where.createdAt = { gte: since };
    }

    const movements = await prisma.storeMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 300,
      include: { product: { select: { name: true, unit: true } } },
    });

    const workerIds = Array.from(new Set(movements.map((m) => m.workerId).filter(Boolean) as string[]));
    const workers = workerIds.length ? await prisma.worker.findMany({ where: { id: { in: workerIds } }, select: { id: true, name: true } }) : [];
    const wname = new Map(workers.map((w) => [w.id, w.name]));

    const rows = movements.map((m) => ({
      id: m.id,
      type: m.type,
      delta: m.delta,
      balance: m.balance,
      unit: m.product?.unit || "piece",
      productName: m.product?.name || "—",
      workerName: m.workerId ? wname.get(m.workerId) || null : null,
      supplier: m.supplier || null,
      reason: m.reason || null,
      byName: m.byName || null,
      createdAt: m.createdAt.toISOString(),
    }));
    return NextResponse.json({ movements: rows });
  } catch (e) {
    console.error("API error [/api/store/movements]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
