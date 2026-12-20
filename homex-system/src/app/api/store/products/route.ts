import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseStore } from "@/lib/store-access";
import { randomBarcode, isCode128B } from "@/lib/barcode";
import { roundMoney } from "@/lib/utils";
import { tmsg } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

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

// GET: product list (search + low-stock filter), or ?summary=1 for counts.
export async function GET(req: NextRequest) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const sp = req.nextUrl.searchParams;

    const products = await prisma.storeProduct.findMany({
      where: { isActive: true },
      include: { photos: { take: 1, orderBy: { createdAt: "asc" } } },
      orderBy: { name: "asc" },
    });
    const rows = products.map((p) => ({
      id: p.id, name: p.name, code: p.code, barcode: p.barcode, category: p.category,
      unit: p.unit, location: p.location, stock: p.stock, minStock: p.minStock,
      cost: p.cost, value: roundMoney(p.stock * p.cost),
      low: p.stock <= 0 ? "out" : p.stock <= p.minStock ? "low" : "ok",
      photo: p.photos[0]?.url || null,
    }));

    // Global summary (always over ALL products, independent of filters).
    const summary = {
      total: rows.length,
      out: rows.filter((r) => r.low === "out").length,
      low: rows.filter((r) => r.low === "low").length,
      value: roundMoney(rows.reduce((s, r) => s + r.value, 0)),
    };
    if (sp.get("summary") === "1") return NextResponse.json(summary);

    const q = (sp.get("q") || "").trim().toLowerCase();
    const filter = sp.get("filter"); // low | out
    const category = sp.get("category"); // one of CATEGORIES, or "all"
    const sort = sp.get("sort") || "name"; // name | low | stock | value
    let out = rows;
    if (q) out = out.filter((r) => r.name.toLowerCase().includes(q) || (r.code || "").toLowerCase().includes(q) || r.barcode.includes(q));
    if (category && category !== "all" && CATEGORIES.includes(category)) out = out.filter((r) => r.category === category);
    if (filter === "low") out = out.filter((r) => r.low !== "ok");
    const rank: Record<string, number> = { out: 0, low: 1, ok: 2 };
    if (sort === "low") out = [...out].sort((a, b) => (rank[a.low] - rank[b.low]) || a.name.localeCompare(b.name));
    else if (sort === "stock") out = [...out].sort((a, b) => b.stock - a.stock);
    else if (sort === "value") out = [...out].sort((a, b) => b.value - a.value);
    return NextResponse.json({ products: out, summary });
  } catch (e) {
    console.error("API error [/api/store/products] GET:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// POST: create a product. Barcode is the supplier's if given, else generated.
export async function POST(req: NextRequest) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const body = await req.json();
    const name = (body.name || "").trim();
    if (!name) return NextResponse.json({ error: await tmsg("الاسم مطلوب") }, { status: 400 });

    let barcode = (body.barcode || "").trim();
    if (barcode) {
      if (!isCode128B(barcode)) return NextResponse.json({ error: await tmsg("باركود غير صالح") }, { status: 400 });
      const dup = await prisma.storeProduct.findUnique({ where: { barcode } });
      if (dup) return NextResponse.json({ error: await tmsg("الباركود مستخدم لمنتج آخر"), code: "dup_barcode" }, { status: 409 });
    } else {
      // Generate a unique one (retry on the rare clash).
      for (let i = 0; i < 5; i++) {
        const cand = randomBarcode();
        if (!(await prisma.storeProduct.findUnique({ where: { barcode: cand } }))) { barcode = cand; break; }
      }
      if (!barcode) return NextResponse.json({ error: await tmsg("تعذّر توليد باركود") }, { status: 500 });
    }

    const num = (v: unknown) => { const n = Number(v); return isFinite(n) && n >= 0 ? n : 0; };
    const product = await prisma.storeProduct.create({
      data: {
        name,
        code: typeof body.code === "string" && body.code.trim() ? body.code.trim().slice(0, 60) : null,
        barcode,
        category: CATEGORIES.includes(body.category) ? body.category : "other",
        unit: UNITS.includes(body.unit) ? body.unit : "piece",
        location: typeof body.location === "string" && body.location.trim() ? body.location.trim().slice(0, 60) : null,
        stock: num(body.stock),
        minStock: num(body.minStock),
        cost: num(body.cost),
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null,
      },
    });
    // Record the opening balance as an "in" movement so history is complete.
    if (product.stock > 0) {
      await prisma.storeMovement.create({
        data: { productId: product.id, type: "in", delta: product.stock, balance: product.stock, reason: "رصيد افتتاحي", byId: g.user.id, byName: g.user.name || null },
      }).catch(() => {});
    }
    return NextResponse.json(product, { status: 201 });
  } catch (e) {
    console.error("API error [/api/store/products] POST:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
