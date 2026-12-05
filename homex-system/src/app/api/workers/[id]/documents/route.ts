import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { userCan } from "@/lib/permissions";

const TYPES = ["passport", "resident_id", "visa", "labor_card", "other"];

async function guard() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!userCan(String((session.user as { role?: string })?.role || ""), "workers")) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user: session.user as { id: string } };
}

function parseExpiry(v: unknown): Date | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  // Anchor at noon UTC so the date stays the same calendar day in Oman (UTC+4).
  return new Date(v + "T12:00:00.000Z");
}

// POST: add a document to the worker.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const { id } = await params;
    const body = await req.json();
    const type = TYPES.includes(body.type) ? body.type : "other";
    const doc = await prisma.workerDocument.create({
      data: {
        workerId: id,
        type,
        number: typeof body.number === "string" && body.number.trim() ? body.number.trim().slice(0, 60) : null,
        expiryDate: parseExpiry(body.expiryDate),
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null,
        createdBy: g.user.id,
      },
    });
    return NextResponse.json(doc);
  } catch (e) {
    console.error("API error [worker documents POST]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// PATCH: edit a document (by docId in body).
export async function PATCH(req: NextRequest) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const body = await req.json();
    if (!body.docId) return NextResponse.json({ error: "docId required" }, { status: 400 });
    const data: Prisma.WorkerDocumentUpdateInput = {};
    if (TYPES.includes(body.type)) data.type = body.type;
    if (body.number !== undefined) data.number = typeof body.number === "string" && body.number.trim() ? body.number.trim().slice(0, 60) : null;
    if (body.expiryDate !== undefined) data.expiryDate = parseExpiry(body.expiryDate);
    if (body.note !== undefined) data.note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;
    const doc = await prisma.workerDocument.update({ where: { id: body.docId }, data });
    return NextResponse.json(doc);
  } catch (e) {
    console.error("API error [worker documents PATCH]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE: remove a document (?docId=...).
export async function DELETE(req: NextRequest) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const docId = req.nextUrl.searchParams.get("docId");
    if (!docId) return NextResponse.json({ error: "docId required" }, { status: 400 });
    await prisma.workerDocument.delete({ where: { id: docId } });
    return NextResponse.json({ deleted: true });
  } catch (e) {
    console.error("API error [worker documents DELETE]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
