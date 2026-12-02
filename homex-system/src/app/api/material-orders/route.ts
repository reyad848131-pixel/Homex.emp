import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { normalizeCredential } from "@/lib/text";
import { tmsg } from "@/lib/i18n-server";

const CATS = ["fabric", "wood", "foam", "accessory", "other"];

async function guard() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const user = session.user as { id: string; role: string };
  if (!(await userCan(user.role, "purchasing"))) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user };
}

const orderInclude = {
  customer: { select: { name: true, phone: true, phoneCode: true, governorate: true, wilayat: true } },
  materialOrders: { include: { supplier: true }, orderBy: { createdAt: "asc" as const } },
};

export async function GET(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  try {
    const search = req.nextUrl.searchParams.get("search")?.trim();
    if (search) {
      // Find matching orders to start/continue a material request on.
      const s = normalizeCredential(search);
      const orders = await prisma.quotation.findMany({
        where: {
          OR: [
            { quoteNumber: { contains: s, mode: "insensitive" } },
            { originalNumber: { contains: s, mode: "insensitive" } },
            { customer: { name: { contains: search, mode: "insensitive" } } },
          ],
        },
        include: orderInclude,
        orderBy: { createdAt: "desc" },
        take: 12,
      });
      return NextResponse.json(orders);
    }
    if (req.nextUrl.searchParams.get("view") === "supplier") {
      // Flat pending lines (not received) across all orders, for batch ordering.
      // Exclude lines whose quotation was deleted (the global soft-delete filter
      // only applies when quotation is the top-level model, not via this relation).
      const lines = await prisma.materialOrder.findMany({
        where: { status: { in: ["needed", "ordered"] }, quotation: { deletedAt: null } },
        include: { supplier: true, quotation: { select: { id: true, quoteNumber: true, customer: { select: { name: true } } } } },
        orderBy: { createdAt: "asc" },
      });
      return NextResponse.json(lines);
    }
    // Default: every order that already has material requests (active procurement).
    const orders = await prisma.quotation.findMany({
      where: { materialOrders: { some: {} } },
      include: orderInclude,
      orderBy: { deliveryDate: "asc" },
      take: 200,
    });
    return NextResponse.json(orders);
  } catch (e) {
    console.error("API error [/api/material-orders]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  try {
    const body = await req.json();
    const quotationId = String(body.quotationId || "");
    const name = String(body.name || "").trim();
    if (!quotationId || !name) return NextResponse.json({ error: await tmsg("بيانات ناقصة") }, { status: 400 });
    // Never attach materials to a deleted/missing quotation (findFirst respects
    // the soft-delete filter → a trashed quote returns null).
    const q = await prisma.quotation.findFirst({ where: { id: quotationId }, select: { id: true } });
    if (!q) return NextResponse.json({ error: await tmsg("الكوتيشن غير موجود أو محذوف") }, { status: 404 });
    const qty = Number(body.quantity);
    const cost = Number(body.cost);
    const created = await prisma.materialOrder.create({
      data: {
        quotationId,
        name,
        code: typeof body.code === "string" && body.code.trim() ? body.code.trim() : null,
        category: CATS.includes(body.category) ? body.category : "other",
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        unit: body.unit || "meter",
        cost: Number.isFinite(cost) && cost > 0 ? cost : null,
        supplierId: body.supplierId || null,
        materialId: body.materialId || null,
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
        createdBy: g.user.id,
      },
      include: { supplier: true },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    console.error("API error [/api/material-orders]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
