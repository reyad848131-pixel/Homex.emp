import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { userCan } from "@/lib/permissions";
import { uploadDocument, deleteDocument, cloudinaryReady } from "@/lib/cloudinary";

export const runtime = "nodejs";

const TYPES = ["passport", "resident_id", "visa", "labor_card", "other"];
// Vercel caps the serverless request body near 4.5 MB; base64 inflates ~1.37×,
// so keep the whole data URL under this and real files under ~3 MB.
const MAX_FILE_B64 = Math.floor(4.3 * 1024 * 1024);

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

function mimeOf(dataUrl: string): string | null {
  const m = /^data:([a-z0-9.+/-]+);base64,/i.exec(dataUrl);
  return m ? m[1].toLowerCase() : null;
}
const allowedMime = (mime: string) => mime.startsWith("image/") || mime === "application/pdf";

// Validate + upload an attached scan. Returns the fields to persist, or a
// NextResponse error to short-circuit with.
async function handleUpload(dataUrl: unknown, fileName: unknown) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
    return { error: NextResponse.json({ error: "bad file", code: "bad_type" }, { status: 400 }) };
  }
  const mime = mimeOf(dataUrl);
  if (!mime || !allowedMime(mime)) {
    return { error: NextResponse.json({ error: "unsupported type", code: "bad_type" }, { status: 400 }) };
  }
  if (dataUrl.length > MAX_FILE_B64) {
    return { error: NextResponse.json({ error: "file too large", code: "too_large" }, { status: 413 }) };
  }
  if (!cloudinaryReady()) {
    return { error: NextResponse.json({ error: "storage not configured", code: "no_storage" }, { status: 503 }) };
  }
  const up = await uploadDocument(dataUrl);
  const name = typeof fileName === "string" && fileName.trim() ? fileName.trim().slice(0, 160) : null;
  return {
    fields: {
      filePublicId: up.publicId,
      fileResourceType: up.resourceType,
      fileMime: mime,
      fileName: name,
      fileBytes: up.bytes,
    },
  };
}

// POST: add a document to the worker (optionally with an attached scan).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const { id } = await params;
    const body = await req.json();
    const type = TYPES.includes(body.type) ? body.type : "other";

    let fileFields: Record<string, unknown> = {};
    if (body.fileDataUrl) {
      const r = await handleUpload(body.fileDataUrl, body.fileName);
      if (r.error) return r.error;
      fileFields = r.fields!;
    }

    const doc = await prisma.workerDocument.create({
      data: {
        workerId: id,
        type,
        number: typeof body.number === "string" && body.number.trim() ? body.number.trim().slice(0, 60) : null,
        expiryDate: parseExpiry(body.expiryDate),
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null,
        createdBy: g.user.id,
        ...fileFields,
      },
    });
    return NextResponse.json(doc);
  } catch (e) {
    console.error("API error [worker documents POST]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// PATCH: edit a document (by docId in body). Supports replacing or removing the
// attached scan.
export async function PATCH(req: NextRequest) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const body = await req.json();
    if (!body.docId) return NextResponse.json({ error: "docId required" }, { status: 400 });

    const existing = await prisma.workerDocument.findUnique({ where: { id: body.docId } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const data: Prisma.WorkerDocumentUpdateInput = {};
    if (TYPES.includes(body.type)) data.type = body.type;
    if (body.number !== undefined) data.number = typeof body.number === "string" && body.number.trim() ? body.number.trim().slice(0, 60) : null;
    if (body.expiryDate !== undefined) data.expiryDate = parseExpiry(body.expiryDate);
    if (body.note !== undefined) data.note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;

    if (body.removeFile === true) {
      if (existing.filePublicId) await deleteDocument(existing.filePublicId, (existing.fileResourceType as "image" | "raw") || "image");
      data.filePublicId = null; data.fileResourceType = null; data.fileMime = null; data.fileName = null; data.fileBytes = null;
    } else if (body.fileDataUrl) {
      const r = await handleUpload(body.fileDataUrl, body.fileName);
      if (r.error) return r.error;
      // Upload of the replacement succeeded — now drop the old one.
      if (existing.filePublicId) await deleteDocument(existing.filePublicId, (existing.fileResourceType as "image" | "raw") || "image");
      Object.assign(data, r.fields!);
    }

    const doc = await prisma.workerDocument.update({ where: { id: body.docId }, data });
    return NextResponse.json(doc);
  } catch (e) {
    console.error("API error [worker documents PATCH]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE: remove a document (?docId=...) and its attached scan.
export async function DELETE(req: NextRequest) {
  try {
    const g = await guard();
    if (g.error) return g.error;
    const docId = req.nextUrl.searchParams.get("docId");
    if (!docId) return NextResponse.json({ error: "docId required" }, { status: 400 });
    const doc = await prisma.workerDocument.findUnique({ where: { id: docId } });
    if (doc?.filePublicId) await deleteDocument(doc.filePublicId, (doc.fileResourceType as "image" | "raw") || "image");
    await prisma.workerDocument.delete({ where: { id: docId } });
    return NextResponse.json({ deleted: true });
  } catch (e) {
    console.error("API error [worker documents DELETE]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
