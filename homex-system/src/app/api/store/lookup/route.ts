import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseStore } from "@/lib/store-access";

export const dynamic = "force-dynamic";

// GET ?barcode=... — resolve a scanned barcode to its product (id + basics),
// so the scanner can jump straight to it.
export async function GET(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role?: string };
    if (!(await canUseStore(String(user.role || ""), user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const barcode = (req.nextUrl.searchParams.get("barcode") || "").trim();
    if (!barcode) return NextResponse.json({ error: "barcode required" }, { status: 400 });
    const p = await prisma.storeProduct.findUnique({
      where: { barcode },
      include: { photos: { take: 1, orderBy: { createdAt: "asc" } } },
    });
    if (!p) return NextResponse.json({ found: false }, { status: 404 });
    return NextResponse.json({
      found: true,
      product: { id: p.id, name: p.name, code: p.code, unit: p.unit, location: p.location, stock: p.stock, minStock: p.minStock, photo: p.photos[0]?.url || null },
    });
  } catch (e) {
    console.error("API error [store lookup]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
