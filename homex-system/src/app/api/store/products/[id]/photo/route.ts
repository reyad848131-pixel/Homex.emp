import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseStore } from "@/lib/store-access";
import { uploadPhoto, deletePhoto, cloudinaryReady } from "@/lib/cloudinary";
import { tmsg } from "@/lib/i18n-server";

export const runtime = "nodejs";

async function guard() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const user = session.user as { id: string; role?: string };
  if (!(await canUseStore(String(user.role || ""), user.id))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return {};
}

// POST: add a product photo (image data URL). Product photos are ordinary
// catalogue images (not personal data).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const dataUrl = String(body.dataUrl || "");
    if (!dataUrl.startsWith("data:image/")) return NextResponse.json({ error: await tmsg("صورة غير صالحة"), code: "bad_type" }, { status: 400 });
    if (dataUrl.length > 8 * 1024 * 1024) return NextResponse.json({ error: await tmsg("حجم الصورة كبير جداً"), code: "too_large" }, { status: 413 });
    if (!cloudinaryReady()) return NextResponse.json({ error: await tmsg("خدمة التخزين غير مربوطة بعد"), code: "no_storage" }, { status: 503 });
    const existing = await prisma.storeProduct.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { url, publicId } = await uploadPhoto(dataUrl, "homex/store");
    const photo = await prisma.storeProductPhoto.create({ data: { productId: id, url, publicId } });
    return NextResponse.json(photo, { status: 201 });
  } catch (e) {
    console.error("API error [store photo POST]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE ?photoId=... — remove a product photo.
export async function DELETE(req: NextRequest) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const photoId = req.nextUrl.searchParams.get("photoId") || "";
    if (!photoId) return NextResponse.json({ error: "photoId required" }, { status: 400 });
    const ph = await prisma.storeProductPhoto.findUnique({ where: { id: photoId } });
    if (ph) { await deletePhoto(ph.publicId).catch(() => {}); await prisma.storeProductPhoto.delete({ where: { id: photoId } }); }
    return NextResponse.json({ deleted: true });
  } catch (e) {
    console.error("API error [store photo DELETE]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
