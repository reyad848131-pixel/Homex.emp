import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications";
import { cronHeaderMatches } from "@/lib/cron-auth";
import { userCan } from "@/lib/permissions";
import { expiryStage, daysLeft } from "@/lib/worker-docs";

// Daily reminder for worker documents nearing expiry (staged at 60/30/7 days and
// on expiry). Notifies every active employee who can manage workers. A per-doc
// notifyStage prevents repeat alerts until the next stage or a renewal.
const AR_TYPE: Record<string, string> = {
  passport: "جواز السفر", resident_id: "بطاقة المقيم", visa: "التأشيرة", labor_card: "بطاقة العمل", other: "مستند",
};

export async function GET(req: NextRequest) {
  try {
    const isCron = cronHeaderMatches(req.headers.get("authorization"), process.env.CRON_SECRET);
    if (!isCron) {
      const session = await getAuth();
      const role = (session?.user as { role?: string } | undefined)?.role;
      if (!session || (role !== "admin" && role !== "ceo")) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    // Documents with an expiry, on active workers, not yet at their final stage.
    const docs = await prisma.workerDocument.findMany({
      where: { expiryDate: { not: null }, worker: { isActive: true } },
      select: { id: true, type: true, expiryDate: true, notifyStage: true, workerId: true, worker: { select: { name: true } } },
    });

    // Resolve recipients: active employees whose role grants "workers".
    const employees = await prisma.employee.findMany({ where: { isActive: true }, select: { id: true, role: true } });
    const roleAllowed = new Map<string, boolean>();
    for (const role of new Set(employees.map((e) => e.role))) {
      roleAllowed.set(role, await userCan(role, "workers"));
    }
    const recipients = employees.filter((e) => roleAllowed.get(e.role)).map((e) => e.id);

    let notified = 0;
    for (const d of docs) {
      const stage = expiryStage(d.expiryDate);
      if (stage <= d.notifyStage) continue; // already alerted for this (or a later) stage

      const dl = daysLeft(d.expiryDate) ?? 0;
      const typeAr = AR_TYPE[d.type] || AR_TYPE.other;
      const expired = dl < 0;
      const title = expired ? "مستند عامل منتهٍ" : "مستند عامل قارب على الانتهاء";
      const body = expired
        ? `${d.worker?.name || ""}: ${typeAr} منتهٍ منذ ${Math.abs(dl)} يوم — يجب تجديده.`
        : `${d.worker?.name || ""}: ${typeAr} ينتهي خلال ${dl} يوم.`;

      for (const empId of recipients) {
        await notify(empId, title, body, expired ? "error" : "warning", `/workers/${d.workerId}`).catch(() => {});
      }
      await prisma.workerDocument.update({ where: { id: d.id }, data: { notifyStage: stage } }).catch(() => {});
      notified++;
    }

    return NextResponse.json({ ok: true, advanced: notified, recipients: recipients.length });
  } catch (err) {
    console.error("Cron worker-docs-check error:", err);
    return NextResponse.json({ error: "Worker docs check failed" }, { status: 500 });
  }
}
