import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCan } from "@/lib/permissions";
import { signedFaceAvatarUrl, cloudinaryReady } from "@/lib/cloudinary";
import { canAccessWorkerDocs, workerDocsAllowIds } from "@/lib/worker-docs-access";

export const runtime = "nodejs";

// GET: stream the worker's face-cropped profile photo.
//
// The photo is derived from a document scan stored privately on Cloudinary
// (type=authenticated). Same security model as the document proxy: only a signed
// viewer with the "workers" permission can reach it, the Cloudinary URL is never
// exposed, and a face (biometric PII) is never served from a public URL.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as { id: string; role?: string };
    const role = String(user?.role || "");
    if (!(await userCan(role, "workers"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (!canAccessWorkerDocs(role, user.id, await workerDocsAllowIds())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const worker = await prisma.worker.findUnique({ where: { id }, select: { photoPublicId: true } });
    if (!worker?.photoPublicId) return NextResponse.json({ error: "No photo" }, { status: 404 });
    if (!cloudinaryReady()) return NextResponse.json({ error: "storage not configured" }, { status: 503 });

    const url = signedFaceAvatarUrl(worker.photoPublicId);
    const upstream = await fetch(url);
    if (!upstream.ok) {
      console.error("Worker avatar fetch failed:", upstream.status);
      return NextResponse.json({ error: "fetch failed" }, { status: 502 });
    }
    const buf = await upstream.arrayBuffer();

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
        // Per-viewer browser cache only — never a shared/CDN cache.
        "Cache-Control": "private, max-age=600",
      },
    });
  } catch (e) {
    console.error("API error [worker avatar GET]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
