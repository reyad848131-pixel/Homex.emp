import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseStore } from "@/lib/store-access";
import { code128SVG } from "@/lib/barcode";

export const dynamic = "force-dynamic";

function esc(s: string | null | undefined): string {
  if (!s) return "";
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// GET ?copies=N — a printable sheet of barcode labels for the product.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role?: string };
    if (!(await canUseStore(String(user.role || ""), user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;
    const p = await prisma.storeProduct.findUnique({ where: { id } });
    if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const copies = Math.min(60, Math.max(1, parseInt(req.nextUrl.searchParams.get("copies") || "1", 10) || 1));
    const svg = code128SVG(p.barcode, { height: 46, module: 2 }) || "";
    const num = p.barcode.replace(/(.{4})/g, "$1 ").trim();

    const label = `<div class="label">
      <div class="ln">${esc(p.name)}</div>
      <div class="lc">${esc(p.code || "")}${p.code && p.location ? " · " : ""}${esc(p.location || "")}</div>
      <div class="bc">${svg}</div>
      <div class="bn">${esc(num)}</div>
    </div>`;

    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ملصق — ${esc(p.name)}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:system-ui,"Segoe UI",Tahoma,Arial,sans-serif;background:#eceae4;color:#111;padding:16px}
  .bar{position:sticky;top:0;display:flex;gap:10px;justify-content:center;margin-bottom:16px}
  .bar button,.bar a{font-family:inherit;font-weight:700;font-size:14px;border-radius:9px;padding:10px 16px;border:1px solid #ccc;cursor:pointer;text-decoration:none;color:#111;background:#fff}
  .bar .pr{background:#4a5740;color:#fff;border-color:#4a5740}
  .sheet{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;max-width:900px;margin:0 auto}
  .label{background:#fff;border:1px solid #ddd;border-radius:10px;padding:12px;text-align:center;break-inside:avoid}
  .label .ln{font-weight:800;font-size:15px}
  .label .lc{font-size:11px;color:#555;margin-top:2px;min-height:14px}
  .label .bc{margin:8px auto 2px;max-width:100%}
  .label .bc svg{max-width:100%;height:auto}
  .label .bn{font-family:ui-monospace,Menlo,monospace;font-size:12px;letter-spacing:1px;color:#111}
  @media print{body{background:#fff;padding:0}.bar{display:none}.sheet{max-width:100%}@page{margin:8mm}}
</style></head><body>
<div class="bar"><a href="/store/${esc(p.id)}">← رجوع</a><button class="pr" onclick="window.print()">⎙ طباعة الملصقات</button></div>
<div class="sheet">${Array.from({ length: copies }).map(() => label).join("")}</div>
</body></html>`;
    return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("API error [store label]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
