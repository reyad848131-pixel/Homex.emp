import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/settings";
import { logAction } from "@/lib/audit";
import { mergeSheets } from "@/lib/sheets";
import { pricingEditorIds, canManagePricing } from "@/lib/pricing-access";
import { tmsg } from "@/lib/i18n-server";

// Effective wood-sheet counts per product type, used to auto-estimate the sheets
// a quotation needs. INTERNAL: readable by any signed-in user (the quote detail
// computes its total from it); only pricing managers may change it.
export async function GET() {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let stored: unknown = {};
    try { stored = JSON.parse((await getSetting("sheets", "")) || "{}"); } catch { stored = {}; }
    const res = NextResponse.json(mergeSheets(stored));
    res.headers.set("Cache-Control", "private, max-age=60, stale-while-revalidate=300");
    return res;
  } catch (e) {
    console.error("API error [/api/sheets GET]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as any;

    const editorIds = await pricingEditorIds().catch(() => [] as string[]);
    if (!canManagePricing(user.civilId, user.id, editorIds)) {
      return NextResponse.json({ error: await tmsg("غير مصرّح بتعديل عدد الشيتات"), code: "forbidden" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    // Re-validate/normalise through mergeSheets so only known, numeric fields are
    // ever stored — a tampered payload can't inject arbitrary keys.
    const clean = mergeSheets(body);
    await setSetting("sheets", JSON.stringify(clean));
    await logAction(user.id, "update", "sheets", undefined, JSON.stringify(clean)).catch(() => {});
    return NextResponse.json(clean);
  } catch (e) {
    console.error("API error [/api/sheets PUT]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
