import { v2 as cloudinary } from "cloudinary";

// Cloudinary holds the production photos (separate from our app/DB so storage
// stays light). Configured from env vars added in Vercel after creating a
// (free) Cloudinary account:
//   CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
let configured = false;
function ensure() {
  if (configured) return true;
  const cloud_name = process.env.CLOUDINARY_CLOUD_NAME;
  const api_key = process.env.CLOUDINARY_API_KEY;
  const api_secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud_name || !api_key || !api_secret) return false;
  cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
  configured = true;
  return true;
}

export function cloudinaryReady(): boolean {
  return ensure();
}

// Upload a data URL (base64) image. Returns the secure URL + publicId (needed to
// delete later). Images are delivered auto-optimized (format/quality) via the
// stored URL transformations when we request them.
export async function uploadPhoto(dataUrl: string, folder = "homex/items"): Promise<{ url: string; publicId: string }> {
  if (!ensure()) throw new Error("Cloudinary not configured");
  const res = await cloudinary.uploader.upload(dataUrl, {
    folder,
    resource_type: "image",
    // Cap stored size and strip metadata — a second safety net on top of the
    // client-side compression.
    transformation: [{ width: 1600, height: 1600, crop: "limit", quality: "auto:good" }],
  });
  return { url: res.secure_url, publicId: res.public_id };
}

export async function deletePhoto(publicId: string): Promise<void> {
  if (!ensure()) return;
  try { await cloudinary.uploader.destroy(publicId, { resource_type: "image" }); }
  catch (e) { console.error("Cloudinary destroy failed:", e); }
}

// ── Private worker documents (passport / ID scans) ──────────────────────────
// These are SENSITIVE. They are uploaded as type="authenticated", so Cloudinary
// refuses to serve them from any plain/public URL — a valid signature (which
// only our server can produce with the API secret) is required. We store just
// the identifiers in the DB, never a usable URL, and stream the bytes back
// through a permission-gated proxy route.

type DocResourceType = "image" | "raw" | "video";

export async function uploadDocument(
  dataUrl: string,
  folder = "homex/worker-docs",
): Promise<{ publicId: string; resourceType: DocResourceType; bytes: number; format?: string }> {
  if (!ensure()) throw new Error("Cloudinary not configured");
  const res = await cloudinary.uploader.upload(dataUrl, {
    folder,
    resource_type: "auto",
    type: "authenticated", // private — not reachable without a signed URL
  });
  return {
    publicId: res.public_id,
    resourceType: res.resource_type as DocResourceType,
    bytes: res.bytes,
    format: res.format,
  };
}

export async function deleteDocument(publicId: string, resourceType: DocResourceType = "image"): Promise<void> {
  if (!ensure()) return;
  try { await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, type: "authenticated" }); }
  catch (e) { console.error("Cloudinary doc destroy failed:", e); }
}

// A signed, authenticated delivery URL. Only valid because it carries a
// signature generated with the API secret — the server fetches it and proxies
// the bytes; it is never handed to the browser.
export function signedDocumentUrl(publicId: string, resourceType: DocResourceType = "image"): string {
  ensure();
  return cloudinary.url(publicId, { resource_type: resourceType, type: "authenticated", sign_url: true, secure: true });
}

// A signed, face-cropped square derived from a document scan — used as the
// worker's profile photo. Cloudinary's built-in face detection centres the crop
// on the face; if none is found it falls back to the image centre. Only works on
// image resources (not PDFs). Served through the private avatar proxy.
export function signedFaceAvatarUrl(publicId: string, size = 256): string {
  ensure();
  return cloudinary.url(publicId, {
    resource_type: "image",
    type: "authenticated",
    sign_url: true,
    secure: true,
    transformation: [{ width: size, height: size, crop: "thumb", gravity: "face", quality: "auto:good" }],
  });
}
