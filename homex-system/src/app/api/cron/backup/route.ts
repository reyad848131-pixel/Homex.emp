import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { buildBackup, createSnapshot } from "@/lib/backup";
import { buildExportWorkbook } from "@/lib/excel";
import { isEmailConfigured, sendMail } from "@/lib/email";
import { notifyAdmins } from "@/lib/notifications";
import { cronHeaderMatches } from "@/lib/cron-auth";

// Emails the backup off-site to the company inbox (BACKUP_EMAIL): a readable
// Excel workbook plus a complete JSON snapshot for restoring. No-op unless email
// is configured (RESEND_API_KEY + BACKUP_EMAIL). This is the primary backup once
// configured, so nothing needs to be stored in the database.
async function emailBackup(): Promise<string> {
  if (!isEmailConfigured()) return "skipped";
  try {
    const date = new Date().toISOString().split("T")[0];
    const xlsx = await buildExportWorkbook();
    const snapshot = await buildBackup();
    const json = Buffer.from(JSON.stringify(snapshot));
    const res = await sendMail({
      subject: `النسخة الاحتياطية الأسبوعية — ${date}`,
      html: `<div dir="rtl" style="font-family:sans-serif">مرفقة النسخة الاحتياطية الكاملة بتاريخ ${date}:<br>• ملف Excel للقراءة والاطّلاع.<br>• ملف JSON كامل للاسترجاع عند الحاجة.<br><br>احتفظ بهذا البريد في مكان آمن.</div>`,
      attachments: [
        { filename: `backup-${date}.xlsx`, content: xlsx.toString("base64") },
        { filename: `backup-${date}.json`, content: json.toString("base64") },
      ],
    });
    return res.ok ? "sent" : `error: ${res.error}`;
  } catch (e: any) {
    return `error: ${e?.message || "failed"}`;
  }
}

// Scheduled automatic backup. Invoked by Vercel Cron (see vercel.json) with an
// "Authorization: Bearer <CRON_SECRET>" header, or manually by an admin.
export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;
    const isCron = cronHeaderMatches(authHeader, cronSecret);

    if (!isCron) {
      // Not a valid cron call — require an authenticated admin instead.
      const session = await getAuth();
      const user = session?.user as any;
      if (!session || user?.role !== "admin" && user?.role !== "ceo") {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    // Off-site email backup runs weekly (Friday) on cron, or on demand via ?email=1.
    const forceEmail = req.nextUrl.searchParams.get("email") === "1";
    const weekly = new Date().getDay() === 5; // Friday
    const wantEmail = forceEmail || (isCron && weekly);

    let email: string | undefined;
    if (wantEmail) email = await emailBackup();

    // Store a snapshot inside the database ONLY as a fallback — when the off-site
    // email backup wasn't sent (not configured, failed, or this isn't an email
    // run). Once email backups work, nothing heavy is written to the database.
    let row: unknown = null;
    if (email !== "sent") {
      row = await createSnapshot(isCron ? "auto" : "manual");
    }

    // Keep admins informed when the off-site copy didn't go out.
    if (email && email.startsWith("error:")) {
      await notifyAdmins("تعذّر إرسال النسخة الاحتياطية بالبريد", `فشل الإرسال: ${email} — حُفظت نسخة داخل النظام بدلاً من ذلك.`, "warning", "/settings").catch(() => {});
    } else if (wantEmail && email === "skipped") {
      await notifyAdmins("النسخة الاحتياطية تُحفظ داخل النظام فقط", "لم يُضبط البريد (RESEND_API_KEY + BACKUP_EMAIL)؛ حُفظت النسخة داخل النظام. اضبط البريد لحفظها خارجياً وتقليل الاستهلاك.", "warning", "/settings").catch(() => {});
    }

    return NextResponse.json({ ok: true, backup: row, ...(email ? { email } : {}) });
  } catch (err) {
    console.error("Cron backup error:", err);
    // A failed automatic backup is a reliability risk — alert admins in-app so
    // it isn't missed (best-effort; never let notifying mask the original error).
    await notifyAdmins("فشل النسخ الاحتياطي التلقائي", `لم تكتمل النسخة الاحتياطية: ${(err as any)?.message || "خطأ غير معروف"}`, "error", "/settings").catch(() => {});
    return NextResponse.json({ error: "Backup failed" }, { status: 500 });
  }
}
