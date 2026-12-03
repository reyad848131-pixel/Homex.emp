import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { userCan } from "@/lib/permissions";
import { tmsg } from "@/lib/i18n-server";

export const CATEGORIES = ["materials", "labor", "rent", "utilities", "transport", "other"];

// Managing costs is financial data — gated on the "financials" permission
// (admin/ceo/manager/accountant).
async function guard() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const user = session.user as { id: string; role: string };
  if (!(await userCan(user.role, "financials"))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

export async function GET(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  try {
    const period = req.nextUrl.searchParams.get("period");
    const from = req.nextUrl.searchParams.get("from");
    const to = req.nextUrl.searchParams.get("to");
    const where: { spentAt?: { gte: Date; lt?: Date } } = {};
    if (from && to) {
      // Explicit range (a specific month/week picked in the navigator).
      where.spentAt = { gte: new Date(from), lt: new Date(to) };
    } else if (period) {
      // Boundaries are computed on Oman's calendar (UTC+4, no DST) so "this
      // month/week" matches what the accountant sees — not the server's UTC day.
      const o = new Date(Date.now() + 4 * 3600 * 1000); // read Oman wall-clock via getUTC*
      const y = o.getUTCFullYear(), m = o.getUTCMonth(), d = o.getUTCDate();
      if (period === "week") where.spentAt = { gte: new Date(Date.UTC(y, m, d) - 6 * 864e5) }; // last 7 days incl. today
      else if (period === "year") where.spentAt = { gte: new Date(Date.UTC(y, 0, 1)) };
      else if (period === "month") where.spentAt = { gte: new Date(Date.UTC(y, m, 1)) };
    }
    const expenses = await prisma.expense.findMany({
      where,
      orderBy: { spentAt: "desc" },
      take: 500,
      include: { creator: { select: { name: true } } },
    });
    return NextResponse.json(expenses);
  } catch (e) {
    console.error("API error [/api/expenses]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  try {
    const body = await req.json();
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: await tmsg("المبلغ غير صحيح") }, { status: 400 });
    }
    const category = CATEGORIES.includes(body.category) ? body.category : "other";
    const created = await prisma.expense.create({
      data: {
        amount: Math.round(amount * 1000) / 1000,
        category,
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
        // A date-only value (YYYY-MM-DD) is anchored at noon UTC so it stays the
        // same calendar day in Oman (UTC+4) and never slips into an adjacent month.
        spentAt: typeof body.spentAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.spentAt)
          ? new Date(body.spentAt + "T12:00:00.000Z")
          : (body.spentAt ? new Date(body.spentAt) : new Date()),
        createdBy: g.user.id,
      },
      include: { creator: { select: { name: true } } },
    });
    await logAction(g.user.id, "create", "expense", created.id, `${category} ${created.amount}`);
    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    console.error("API error [/api/expenses]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
