import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { foremanAccessIds, canAccessForeman } from "@/lib/foreman-access";
import { getForemanInsights } from "@/lib/foreman";
import { tmsg } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

// Production insights: stage averages, projected ready dates, at-risk orders.
export async function GET() {
  const session = await getAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as { id: string; civilId: string };
  if (!canAccessForeman(user.civilId, user.id, await foremanAccessIds().catch(() => []))) {
    return NextResponse.json({ error: await tmsg("غير مصرّح") }, { status: 403 });
  }
  return NextResponse.json(await getForemanInsights());
}
