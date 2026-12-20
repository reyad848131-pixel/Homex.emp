import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { canUseStore } from "@/lib/store-access";
import { isCode128B } from "@/lib/barcode";
import { deletePhoto } from "@/lib/cloudinary";
import { tmsg } from "@/lib/i18n-server";

const CATEGORIES = ["fabric", "wood", "foam", "accessory", "other"];
const UNITS = ["piece", "meter", "sheet", "kg", "carton", "box", "roll"];

async function guard() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const user = session.user as { id: string; name?: string; role?: string };
  if (!(await canUseStore(String(user.role || ""), user.id))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

// GET: one product with its photos and movement history.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const { id } = await params;
    const product = await prisma.storeProduct.findUnique({
      where: { id },
      include: {
        photos: { orderBy: { createdAt: "asc" } },
        movements: { orderBy: { createdAt: "desc" }, take: 50 },
      },
    });
    if (!product) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // Resolve worker names referenced in movements.
    const workerIds = Array.from(new Set(product.movements.map((m) => m.workerId).filter(Boolean) as string[]));
    const workers = workerIds.length ? await prisma.worker.findMany({ where: { id: { in: workerIds } }, select: { id: true, name: true } }) : [];
    const wname = new Map(workers.map((w) => [w.id, w.name]));
    const movements = product.movements.map((m) => ({ ...m, workerName: m.workerId ? wname.get(m.workerId) || null : null }));
    return NextResponse.json({ ...product, movements });
  } catch (e) {
    console.error("API error [/api/store/products/[id]] GET:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// PATCH: edit product fields (not stock — that only moves via movements).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const { id } = await params;
    const body = await req.json();
    const data: Prisma.StoreProductUpdateInput = {};
    const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
    if (body.code !== undefined) data.code = str(body.code, 60);
    if (body.location !== undefined) data.location = str(body.location, 60);
    if (body.note !== undefined) data.note = str(body.note, 500);
    if (CATEGORIES.includes(body.category)) data.category = body.category;
    if (UNITS.includes(body.unit)) data.unit = body.unit;
    if (body.minStock !== undefined) { const n = Number(body.minStock); data.minStock = isFinite(n) && n >= 0 ? n : 0; }
    if (body.cost !== undefined) { const n = Number(body.cost); data.cost = isFinite(n) && n >= 0 ? n : 0; }
    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    if (body.barcode !== undefined) {
      const bc = String(body.barcode).trim();
      if (!bc || !isCode128B(bc)) return NextResponse.json({ error: await tmsg("باركود غير صالح") }, { status: 400 });
      const dup = await prisma.storeProduct.findFirst({ where: { barcode: bc, id: { not: id } } });
      if (dup) return NextResponse.json({ error: await tmsg("الباركود مستخدم لمنتج آخر"), code: "dup_barcode" }, { status: 409 });
      data.barcode = bc;
    }
    const product = await prisma.storeProduct.update({ where: { id }, data });
    return NextResponse.json(product);
  } catch (e) {
    console.error("API error [/api/store/products/[id]] PATCH:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE: remove a product (and its photos from storage). Movements cascade.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const { id } = await params;
    const photos = await prisma.storeProductPhoto.findMany({ where: { productId: id }, select: { publicId: true } });
    for (const ph of photos) await deletePhoto(ph.publicId).catch(() => {});
    await prisma.storeProduct.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (e) {
    console.error("API error [/api/store/products/[id]] DELETE:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
