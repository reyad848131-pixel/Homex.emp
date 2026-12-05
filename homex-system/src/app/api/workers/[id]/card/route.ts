import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { canAccessWorkerDocs, workerDocsAllowIds } from "@/lib/worker-docs-access";
import { loadBrand, esc } from "@/lib/pdf-brand";
import { getLocale } from "@/lib/i18n-server";
import { signedFaceAvatarUrl, cloudinaryReady } from "@/lib/cloudinary";
import { daysLeft, expiryTone } from "@/lib/worker-docs";

export const runtime = "nodejs";

const TYPE_LABEL: Record<string, [string, string]> = {
  passport: ["جواز السفر", "Passport"],
  resident_id: ["بطاقة المقيم", "Resident ID"],
  visa: ["التأشيرة", "Visa"],
  labor_card: ["بطاقة العمل", "Labour card"],
  other: ["مستند", "Document"],
};

// Fetch a signed Cloudinary image and inline it as a data URL so it prints.
async function inlineImage(url: string): Promise<string | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const ct = r.headers.get("content-type") || "image/jpeg";
    const b64 = Buffer.from(await r.arrayBuffer()).toString("base64");
    return `data:${ct};base64,${b64}`;
  } catch { return null; }
}

// GET: a printable worker file (A4) or compact badge (?badge=1), or CSV
// (?format=csv). Requires the workers permission; salary shown only with
// financials. Photo is inlined from the private store.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = String((session.user as { role?: string })?.role || "");
    if (!(await userCan(role, "workers"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { id } = await params;
    const w = await prisma.worker.findUnique({ where: { id }, include: { documents: { orderBy: { type: "asc" } } } });
    if (!w) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // Document scans/photo require the document-access grant; HR info does not.
    const canDocs = canAccessWorkerDocs(role, (session.user as { id: string }).id, await workerDocsAllowIds());
    if (!canDocs) { w.documents = []; w.photoPublicId = null; }

    const locale = await getLocale();
    const en = locale === "en";
    const D = (ar: string, e: string) => (en ? e : ar);
    const fmtDate = (d: Date | null) => d ? new Date(d).toLocaleDateString(en ? "en-GB" : "ar-EG", { year: "numeric", month: "long", day: "numeric" }) : "—";

    // CSV export.
    if (req.nextUrl.searchParams.get("format") === "csv") {
      const head = ["Type", "Number", "Expiry", "Status", "DaysLeft"];
      const lines = [head.join(",")];
      for (const d of w.documents) {
        const dl = daysLeft(d.expiryDate);
        lines.push([
          TYPE_LABEL[d.type]?.[1] || d.type,
          d.number || "",
          d.expiryDate ? new Date(d.expiryDate).toISOString().slice(0, 10) : "",
          expiryTone(d.expiryDate),
          dl ?? "",
        ].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(","));
      }
      const csv = "﻿" + lines.join("\r\n");
      return new NextResponse(csv, { headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${w.name.replace(/[^\w]+/g, "_")}.csv"`,
        "Cache-Control": "private, no-store",
      } });
    }

    const canSeeSalary = await userCan(role, "financials");
    const brand = await loadBrand(locale);
    const badge = req.nextUrl.searchParams.get("badge") === "1";

    // Inline the face photo (if any).
    let photo: string | null = null;
    if (w.photoPublicId && cloudinaryReady()) {
      photo = await inlineImage(signedFaceAvatarUrl(w.photoPublicId, 400));
    }

    const age = (() => {
      if (!w.birthDate) return null;
      const b = new Date(w.birthDate), n = new Date();
      let a = n.getFullYear() - b.getFullYear();
      if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
      return a >= 0 && a < 120 ? a : null;
    })();

    const initials = w.name.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
    const photoHtml = photo
      ? `<img src="${photo}" class="photo" alt="" />`
      : `<div class="photo ph-fallback" style="background:${esc(w.color)}">${esc(initials)}</div>`;

    const infoRows = [
      [D("المهنة", "Job title"), esc(w.jobTitle || "—")],
      [D("الجنسية", "Nationality"), esc(w.nationality || "—")],
      [D("الهاتف", "Phone"), w.phone ? `<span dir="ltr">${esc(w.phone)}</span>` : "—"],
      [D("تاريخ الميلاد", "Date of birth"), fmtDate(w.birthDate) + (age != null ? ` (${age} ${D("سنة", "yrs")})` : "")],
      [D("تاريخ المباشرة", "Start date"), fmtDate(w.startDate)],
      ...(canSeeSalary && w.salary != null ? [[D("الراتب", "Salary"), `${w.salary} ${D("ر.ع", "OMR")}`]] : []),
    ];

    const docRows = w.documents.map((d) => {
      const tone = expiryTone(d.expiryDate);
      const dl = daysLeft(d.expiryDate);
      const toneLabel = tone === "expired" ? D("منتهٍ", "Expired") : tone === "soon" ? `${dl} ${D("يوم", "days")}` : tone === "valid" ? D("ساري", "Valid") : "—";
      const toneCls = tone === "expired" ? "ex" : tone === "soon" ? "soon" : tone === "valid" ? "ok" : "";
      return `<tr>
        <td>${esc(TYPE_LABEL[d.type]?.[en ? 1 : 0] || d.type)}</td>
        <td dir="ltr" class="mono">${esc(d.number || "—")}</td>
        <td class="mono">${fmtDate(d.expiryDate)}</td>
        <td><span class="badge ${toneCls}">${toneLabel}</span></td>
      </tr>`;
    }).join("");

    const html = `<!doctype html><html lang="${en ? "en" : "ar"}" dir="${en ? "ltr" : "rtl"}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(w.name)} — ${D("ملف العامل", "Worker file")}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; color: #18181b; margin: 0; padding: 20px; }
  .sheet { max-width: 720px; margin: 0 auto; }
  .head { display: flex; align-items: center; justify-content: space-between; border-bottom: 3px solid #0f766e; padding-bottom: 12px; margin-bottom: 20px; }
  .brand { font-size: 20px; font-weight: 800; color: #0f766e; }
  .brand small { display:block; font-size: 11px; color:#71717a; font-weight:600; }
  .doc-title { font-size: 13px; font-weight: 700; color:#71717a; }
  .top { display: flex; gap: 20px; align-items: center; margin-bottom: 22px; }
  .photo { width: 120px; height: 120px; border-radius: 16px; object-fit: cover; border: 1px solid #e4e4e7; }
  .ph-fallback { display:grid; place-items:center; font-size: 44px; font-weight: 900; color:#0c0c0e; }
  .name { font-size: 26px; font-weight: 800; margin: 0 0 4px; }
  .tbl { width: 100%; border-collapse: collapse; }
  .info td { padding: 7px 0; font-size: 14px; border-bottom: 1px solid #f1f1f3; }
  .info td:first-child { color:#71717a; font-weight:700; width: 150px; }
  h2 { font-size: 14px; color:#0f766e; margin: 24px 0 8px; }
  .docs { width:100%; border-collapse: collapse; font-size: 13px; }
  .docs th { text-align: ${en ? "left" : "right"}; background:#f4f4f5; padding: 8px; font-size: 12px; color:#52525b; }
  .docs td { padding: 8px; border-bottom: 1px solid #f1f1f3; }
  .mono { font-variant-numeric: tabular-nums; font-family: "SF Mono", Menlo, monospace; }
  .badge { font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px; }
  .badge.ex { background:#fee2e2; color:#b91c1c; } .badge.soon { background:#fef3c7; color:#b45309; } .badge.ok { background:#d1fae5; color:#047857; }
  .foot { margin-top: 28px; font-size: 11px; color:#a1a1aa; text-align:center; border-top:1px solid #f1f1f3; padding-top:10px; }
  ${badge ? ".top{flex-direction:column;text-align:center} .info,.docs-wrap,h2{display:none} .sheet{max-width:360px;border:1px solid #e4e4e7;border-radius:16px;padding:24px}" : ""}
  @media print { body { padding: 0; } .noprint { display:none; } }
</style></head><body onload="setTimeout(()=>window.print(),400)">
<div class="sheet">
  <div class="head">
    <div class="brand">${esc(brand.companyName)}<small>${esc(brand.companySubtitle || "")}</small></div>
    <div class="doc-title">${D("ملف العامل", "Worker file")}</div>
  </div>
  <div class="top">
    ${photoHtml}
    <div>
      <h1 class="name">${esc(w.name)}</h1>
      <div style="color:#71717a;font-weight:600">${esc(w.jobTitle || "")}</div>
    </div>
  </div>
  <table class="tbl info">${infoRows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>
  <div class="docs-wrap">
    <h2>${D("المستندات", "Documents")}</h2>
    <table class="docs">
      <thead><tr><th>${D("النوع", "Type")}</th><th>${D("الرقم", "Number")}</th><th>${D("ينتهي", "Expiry")}</th><th>${D("الحالة", "Status")}</th></tr></thead>
      <tbody>${docRows || `<tr><td colspan="4" style="color:#a1a1aa">${D("لا توجد مستندات", "No documents")}</td></tr>`}</tbody>
    </table>
  </div>
  <div class="foot">${esc(brand.companyName)} · ${new Date().toLocaleDateString(en ? "en-GB" : "ar-EG")}</div>
</div>
</body></html>`;

    return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("API error [worker card GET]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
