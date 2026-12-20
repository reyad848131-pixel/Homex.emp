import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseStore } from "@/lib/store-access";
import { roundMoney } from "@/lib/utils";
import { getLocale } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

const CAT: Record<string, [string, string]> = {
  fabric: ["قماش", "Fabric"], wood: ["خشب", "Wood"], foam: ["إسفنج", "Foam"],
  accessory: ["إكسسوار", "Accessory"], other: ["أخرى", "Other"],
};
const UNIT: Record<string, [string, string]> = {
  piece: ["حبة", "piece"], meter: ["متر", "meter"], sheet: ["لوح", "sheet"], kg: ["كجم", "kg"],
  carton: ["كرتون", "carton"], box: ["صندوق", "box"], roll: ["رول", "roll"],
};

// GET: export the whole inventory as an Excel workbook (bilingual by locale).
export async function GET() {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role?: string };
    if (!(await canUseStore(String(user.role || ""), user.id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const products = await prisma.storeProduct.findMany({ where: { isActive: true }, orderBy: [{ category: "asc" }, { name: "asc" }] });
    const locale = await getLocale();
    const en = locale === "en";
    const D = (ar: string, e: string) => (en ? e : ar);

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(D("المخزون", "Inventory"), { views: [{ rightToLeft: !en }] });
    ws.columns = [
      { header: D("المنتج", "Product"), key: "name", width: 26 },
      { header: D("الكود", "Code"), key: "code", width: 14 },
      { header: D("الباركود", "Barcode"), key: "barcode", width: 18 },
      { header: D("الفئة", "Category"), key: "category", width: 12 },
      { header: D("الموقع", "Location"), key: "location", width: 14 },
      { header: D("الرصيد", "Stock"), key: "stock", width: 10 },
      { header: D("الوحدة", "Unit"), key: "unit", width: 10 },
      { header: D("حد التنبيه", "Min"), key: "min", width: 10 },
      { header: D("الحالة", "Status"), key: "status", width: 12 },
      { header: D("سعر التكلفة", "Unit cost"), key: "cost", width: 12 },
      { header: D("القيمة", "Value"), key: "value", width: 14 },
    ];
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3D3D3D" } };

    let totalValue = 0;
    for (const p of products) {
      const value = roundMoney(p.stock * p.cost);
      totalValue += value;
      const status = p.stock <= 0 ? D("نفد", "Out") : p.stock <= p.minStock ? D("منخفض", "Low") : D("متوفّر", "In stock");
      ws.addRow({
        name: p.name,
        code: p.code || "",
        barcode: p.barcode,
        category: (CAT[p.category] || CAT.other)[en ? 1 : 0],
        location: p.location || "",
        stock: p.stock,
        unit: (UNIT[p.unit] || UNIT.piece)[en ? 1 : 0],
        min: p.minStock,
        status,
        cost: p.cost || 0,
        value,
      });
    }
    // Total row.
    const totalRow = ws.addRow({ name: D("الإجمالي", "Total"), value: roundMoney(totalValue) });
    totalRow.font = { bold: true };

    ws.eachRow((row) => row.eachCell((cell) => { cell.alignment = { horizontal: "center", vertical: "middle" }; cell.border = { bottom: { style: "thin", color: { argb: "FFDDDDDD" } } }; }));

    const buf = await wb.xlsx.writeBuffer();
    const date = new Date().toISOString().split("T")[0];
    return new NextResponse(Buffer.from(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="inventory-${date}.xlsx"`,
      },
    });
  } catch (e) {
    console.error("API error [/api/store/export]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
