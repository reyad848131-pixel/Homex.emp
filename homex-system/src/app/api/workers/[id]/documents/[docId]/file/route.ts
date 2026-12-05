import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { signedDocumentUrl, cloudinaryReady } from "@/lib/cloudinary";
import { canAccessWorkerDocs, workerDocsAllowIds } from "@/lib/worker-docs-access";
import { logAction } from "@/lib/audit";

export const runtime = "nodejs";

// GET: stream a worker document's attached scan to the browser.
//
// Security model: the file lives on Cloudinary as type="authenticated", so it
// cannot be fetched from any public URL. This route (a) verifies the viewer is
// signed in AND holds the "workers" permission, (b) signs a short delivery URL
// with the server-only API secret, (c) fetches the bytes and streams them back.
// The Cloudinary URL itself is never exposed to the client, and nothing here is
// cacheable, so a scan can only ever be seen from inside the system by an
// authorised user.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role?: string };
    const role = String(user?.role || "");
    if (!(await userCan(role, "workers"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (!canAccessWorkerDocs(role, user.id, await workerDocsAllowIds())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id, docId } = await params;
    const doc = await prisma.workerDocument.findUnique({ where: { id: docId } });
    if (!doc || doc.workerId !== id) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // Which side? (front by default, back for two-sided documents)
    const back = req.nextUrl.searchParams.get("side") === "back";
    const publicId = back ? doc.fileBackPublicId : doc.filePublicId;
    const resourceType = (back ? doc.fileBackResourceType : doc.fileResourceType) as "image" | "raw" | null;
    const fileMime = back ? doc.fileBackMime : doc.fileMime;
    const fileName = back ? doc.fileBackName : doc.fileName;
    if (!publicId) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!cloudinaryReady()) return NextResponse.json({ error: "storage not configured" }, { status: 503 });

    const url = signedDocumentUrl(publicId, resourceType || "image");
    const upstream = await fetch(url);
    if (!upstream.ok) {
      console.error("Worker doc fetch failed:", upstream.status);
      return NextResponse.json({ error: "fetch failed" }, { status: 502 });
    }
    const buf = await upstream.arrayBuffer();

    const download = req.nextUrl.searchParams.get("download") === "1";
    // Audit trail: record who opened/downloaded which worker document.
    await logAction(user.id, download ? "worker_doc_download" : "worker_doc_view", "worker_document", docId, `${doc.type}${back ? "/back" : ""}`).catch(() => {});

    const mime = fileMime || upstream.headers.get("content-type") || "application/octet-stream";
    const ext = mime === "application/pdf" ? "pdf" : (mime.split("/")[1] || "bin");
    const safeName = (fileName || `${doc.type}${back ? "-back" : ""}.${ext}`).replace(/[^\w.\-]+/g, "_");

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
        // Never let the private scan sit in any shared/CDN cache.
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (e) {
    console.error("API error [worker document file GET]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
