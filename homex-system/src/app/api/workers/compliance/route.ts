import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { canAccessWorkerDocs, workerDocsAllowIds } from "@/lib/worker-docs-access";
import { daysLeft, expiryTone } from "@/lib/worker-docs";

export const dynamic = "force-dynamic";

// GET: every worker document that has an expiry date, with its computed status,
// soonest first. Feeds the compliance board and the dashboard widget
// (?summary=1 returns just the counts).
export async function GET(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role?: string };
    const role = String(user?.role || "");
    if (!(await userCan(role, "workers"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (!canAccessWorkerDocs(role, user.id, await workerDocsAllowIds())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const summaryOnly = req.nextUrl.searchParams.get("summary") === "1";

    const docs = await prisma.workerDocument.findMany({
      where: { expiryDate: { not: null } },
      select: {
        id: true, type: true, number: true, expiryDate: true,
        worker: { select: { id: true, name: true, color: true, isActive: true, photoPublicId: true } },
      },
      orderBy: { expiryDate: "asc" },
    });

    // Only count/show active workers' documents.
    const active = docs.filter((d) => d.worker?.isActive);
    let expired = 0, soon = 0;
    for (const d of active) {
      const tone = expiryTone(d.expiryDate);
      if (tone === "expired") expired++;
      else if (tone === "soon") soon++;
    }

    if (summaryOnly) return NextResponse.json({ expired, soon, total: expired + soon });

    const rows = active
      .map((d) => ({
        id: d.id, type: d.type, number: d.number,
        expiryDate: d.expiryDate, daysLeft: daysLeft(d.expiryDate), tone: expiryTone(d.expiryDate),
        worker: d.worker,
      }))
      .filter((r) => r.tone === "expired" || r.tone === "soon");

    return NextResponse.json({ expired, soon, rows });
  } catch (e) {
    console.error("API error [/api/workers/compliance]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
