import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { canAccessWorkerDocs, workerDocsAllowIds } from "@/lib/worker-docs-access";

function canManageWorkers(user: { role?: string } | null | undefined) {
  return userCan(String(user?.role || ""), "workers");
}

// GET: one worker with their documents (for the worker profile page).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!(await canManageWorkers(session.user))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const { id } = await params;
    const worker = await prisma.worker.findUnique({
      where: { id },
      include: { documents: { orderBy: { type: "asc" }, include: { history: { orderBy: { changedAt: "desc" }, take: 20 } } } },
    });
    if (!worker) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = session.user as { id: string; role?: string };
    const role = String(user?.role || "");
    // Salary is only visible to users with the financials permission.
    const canSeeSalary = await userCan(role, "financials");
    // Documents (scans/photos) require the document-access grant.
    const canDocs = canAccessWorkerDocs(role, user.id, await workerDocsAllowIds());
    const out = {
      ...worker,
      salary: canSeeSalary ? worker.salary : null,
      documents: canDocs ? worker.documents : [],
      photoPublicId: canDocs ? worker.photoPublicId : null,
    };
    return NextResponse.json({ ...out, canSeeSalary, canDocs });
  } catch (e) {
    console.error("API error [/api/workers/[id]] GET:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// PATCH: update a worker's name / colour / active state / notes (managers only).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!(await canManageWorkers(session.user))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { id } = await params;
    const body = await req.json();
    const data: Record<string, unknown> = {};
    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
    if (typeof body.color === "string") data.color = body.color;
    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    if (Number.isFinite(body.sortOrder)) data.sortOrder = body.sortOrder;
    if (typeof body.notes === "string") data.notes = body.notes.slice(0, 2000) || null;
    // Revert the profile photo back to coloured initials.
    if (body.clearPhoto === true) { data.photoPublicId = null; data.photoResourceType = null; }

    // HR fields.
    const str = (v: unknown, max = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
    const dateOrNull = (v: unknown) => {
      if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
      return new Date(v + "T12:00:00.000Z");
    };
    if (body.nationality !== undefined) data.nationality = str(body.nationality, 60);
    if (body.phone !== undefined) data.phone = str(body.phone, 30);
    if (body.jobTitle !== undefined) data.jobTitle = str(body.jobTitle, 80);
    if (body.birthDate !== undefined) data.birthDate = dateOrNull(body.birthDate);
    if (body.startDate !== undefined) data.startDate = dateOrNull(body.startDate);
    // Salary — only writable with the financials permission.
    if (body.salary !== undefined && (await userCan(String((session.user as { role?: string })?.role || ""), "financials"))) {
      if (body.salary === null || body.salary === "") data.salary = null;
      else { const n = Number(body.salary); data.salary = isFinite(n) && n >= 0 ? n : null; }
    }

    const worker = await prisma.worker.update({ where: { id }, data });
    return NextResponse.json(worker);
  } catch (e) {
    console.error("API error [/api/workers/[id]]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE: remove a worker. If they have any recorded tasks, deactivate instead
// (so their productivity history and the tasks' assignment stay intact).
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!(await canManageWorkers(session.user))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { id } = await params;
    const taskCount = await prisma.itemTask.count({ where: { workerId: id } });
    if (taskCount > 0) {
      await prisma.worker.update({ where: { id }, data: { isActive: false } });
      return NextResponse.json({ deactivated: true });
    }
    await prisma.worker.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (e) {
    console.error("API error [/api/workers/[id]]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
