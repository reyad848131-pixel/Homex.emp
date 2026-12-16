import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = session.user as any;
    const { searchParams } = new URL(req.url);
    const unreadOnly = searchParams.get("unread") === "true";

    // Lightweight poll: just the unread badge count, no notification rows. The
    // bell uses this on its interval and only loads the full list when opened.
    if (searchParams.get("countOnly") === "true") {
      const unreadCount = await prisma.notification.count({ where: { employeeId: user.id, isRead: false } });
      return NextResponse.json({ unreadCount });
    }

    const where: any = { employeeId: user.id };
    if (unreadOnly) where.isRead = false;

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.notification.count({ where: { employeeId: user.id, isRead: false } }),
    ]);

    return NextResponse.json({ notifications, unreadCount });
  } catch (e) {
    console.error("API error [/api/notifications]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = session.user as any;
    const body = await req.json();

    if (body.markAllRead) {
      await prisma.notification.updateMany({
        where: { employeeId: user.id, isRead: false },
        data: { isRead: true },
      });
      return NextResponse.json({ success: true });
    }

    if (body.id) {
      await prisma.notification.updateMany({
        where: { id: body.id, employeeId: user.id },
        data: { isRead: true },
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  } catch (e) {
    console.error("API error [/api/notifications]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
