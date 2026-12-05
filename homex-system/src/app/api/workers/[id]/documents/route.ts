import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { userCan } from "@/lib/permissions";
import { uploadDocument, deleteDocument, cloudinaryReady } from "@/lib/cloudinary";
import { canAccessWorkerDocs, workerDocsAllowIds } from "@/lib/worker-docs-access";

export const runtime = "nodejs";

const TYPES = ["passport", "resident_id", "visa", "labor_card", "other"];
// Vercel caps the serverless request body near 4.5 MB; base64 inflates ~1.37×,
// so keep the whole data URL under this and real files under ~3 MB.
const MAX_FILE_B64 = Math.floor(4.3 * 1024 * 1024);

async function guard() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const user = session.user as { id: string; role?: string };
  const role = String(user?.role || "");
  if (!(await userCan(role, "workers"))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  if (!canAccessWorkerDocs(role, user.id, await workerDocsAllowIds())) {
    return { error: NextResponse.json({ error: "Forbidden", code: "no_doc_access" }, { status: 403 }) };
  }
  return { user };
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

// Re-map front-file fields to the back-side column names.
function toBackFields(f: Record<string, unknown>): Record<string, unknown> {
  return {
    fileBackPublicId: f.filePublicId,
    fileBackResourceType: f.fileResourceType,
    fileBackMime: f.fileMime,
    fileBackName: f.fileName,
    fileBackBytes: f.fileBytes,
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
    let backFields: Record<string, unknown> = {};
    if (body.fileBackDataUrl) {
      const rb = await handleUpload(body.fileBackDataUrl, body.fileBackName);
      if (rb.error) return rb.error;
      backFields = toBackFields(rb.fields!);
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
        ...backFields,
      },
    });

    // Auto profile photo: a passport scan (image) becomes the worker's photo.
    // Also honour an explicit "set as photo" request on any image scan.
    const fMime = fileFields.fileMime as string | undefined;
    const fPublicId = fileFields.filePublicId as string | undefined;
    if (fPublicId && fMime?.startsWith("image/") && (type === "passport" || body.setAsPhoto === true)) {
      await prisma.worker.update({
        where: { id },
        data: { photoPublicId: fPublicId, photoResourceType: (fileFields.fileResourceType as string) || "image" },
      }).catch(() => {});
    }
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

    let uploaded: { filePublicId: string; fileResourceType: string; fileMime: string } | null = null;
    if (body.removeFile === true) {
      if (existing.filePublicId) await deleteDocument(existing.filePublicId, (existing.fileResourceType as "image" | "raw") || "image");
      data.filePublicId = null; data.fileResourceType = null; data.fileMime = null; data.fileName = null; data.fileBytes = null;
    } else if (body.fileDataUrl) {
      const r = await handleUpload(body.fileDataUrl, body.fileName);
      if (r.error) return r.error;
      // Upload of the replacement succeeded — now drop the old one.
      if (existing.filePublicId) await deleteDocument(existing.filePublicId, (existing.fileResourceType as "image" | "raw") || "image");
      Object.assign(data, r.fields!);
      uploaded = { filePublicId: r.fields!.filePublicId as string, fileResourceType: r.fields!.fileResourceType as string, fileMime: r.fields!.fileMime as string };
    }

    // Back side (front/back documents like ID / labour cards).
    if (body.removeBackFile === true) {
      if (existing.fileBackPublicId) await deleteDocument(existing.fileBackPublicId, (existing.fileBackResourceType as "image" | "raw") || "image");
      Object.assign(data, { fileBackPublicId: null, fileBackResourceType: null, fileBackMime: null, fileBackName: null, fileBackBytes: null });
    } else if (body.fileBackDataUrl) {
      const rb = await handleUpload(body.fileBackDataUrl, body.fileBackName);
      if (rb.error) return rb.error;
      if (existing.fileBackPublicId) await deleteDocument(existing.fileBackPublicId, (existing.fileBackResourceType as "image" | "raw") || "image");
      Object.assign(data, toBackFields(rb.fields!));
    }

    // ── Renewal history ──
    // When the number or expiry actually changes AND there was a previous value,
    // snapshot the old values so the renewal trail is preserved.
    const newExpMs = body.expiryDate !== undefined ? ((data.expiryDate as Date | null)?.getTime() ?? null) : (existing.expiryDate?.getTime() ?? null);
    const oldExpMs = existing.expiryDate?.getTime() ?? null;
    const newNum = body.number !== undefined ? ((data.number as string | null) ?? null) : (existing.number ?? null);
    const changed = newExpMs !== oldExpMs || newNum !== (existing.number ?? null);
    if (changed && (existing.number || existing.expiryDate)) {
      await prisma.workerDocumentHistory.create({
        data: { documentId: existing.id, workerId: existing.workerId, oldNumber: existing.number, oldExpiry: existing.expiryDate, changedBy: g.user.id },
      }).catch(() => {});
    }
    // A changed expiry is a renewal — re-arm staged reminders.
    if (newExpMs !== oldExpMs) data.notifyStage = 0;

    const doc = await prisma.workerDocument.update({ where: { id: body.docId }, data });

    // ── Keep the worker's profile photo in sync ──
    // Resolve the document's file state AFTER this change.
    const effType = (data.type as string) ?? existing.type;
    const effPublicId = body.removeFile === true ? null : (uploaded?.filePublicId ?? existing.filePublicId);
    const effResource = body.removeFile === true ? null : (uploaded?.fileResourceType ?? existing.fileResourceType);
    const effMime = body.removeFile === true ? null : (uploaded?.fileMime ?? existing.fileMime);
    const effIsImg = !!effMime?.startsWith("image/");

    const worker = await prisma.worker.findUnique({ where: { id: existing.workerId }, select: { photoPublicId: true } });
    let photoUpdate: { photoPublicId: string | null; photoResourceType: string | null } | null = null;

    if (body.setAsPhoto === true && effIsImg && effPublicId) {
      photoUpdate = { photoPublicId: effPublicId, photoResourceType: effResource };
    } else if (uploaded && effIsImg && effType === "passport") {
      // A (new) passport image auto-becomes the photo.
      photoUpdate = { photoPublicId: effPublicId, photoResourceType: effResource };
    }
    // If the scan that WAS the worker's photo got removed/replaced, repoint or clear.
    if (worker?.photoPublicId && existing.filePublicId && worker.photoPublicId === existing.filePublicId && existing.filePublicId !== effPublicId) {
      photoUpdate = effIsImg && effPublicId ? { photoPublicId: effPublicId, photoResourceType: effResource } : { photoPublicId: null, photoResourceType: null };
    }
    if (photoUpdate) await prisma.worker.update({ where: { id: existing.workerId }, data: photoUpdate }).catch(() => {});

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
    if (doc?.filePublicId) {
      await deleteDocument(doc.filePublicId, (doc.fileResourceType as "image" | "raw") || "image");
      // If this scan was the worker's profile photo, clear it.
      await prisma.worker.updateMany({
        where: { id: doc.workerId, photoPublicId: doc.filePublicId },
        data: { photoPublicId: null, photoResourceType: null },
      }).catch(() => {});
    }
    if (doc?.fileBackPublicId) await deleteDocument(doc.fileBackPublicId, (doc.fileBackResourceType as "image" | "raw") || "image");
    await prisma.workerDocument.delete({ where: { id: docId } });
    return NextResponse.json({ deleted: true });
  } catch (e) {
    console.error("API error [worker documents DELETE]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
