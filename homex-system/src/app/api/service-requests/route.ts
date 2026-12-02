import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { notifyAdmins } from "@/lib/notifications";
import { canEditFieldOps } from "@/lib/permissions";
import { normalizePhone } from "@/lib/text";
import { tmsg } from "@/lib/i18n-server";

const TYPES = ["return", "maintenance", "completion"];

// Overlay the request's own contact snapshot onto the customer object the UI
// reads (quotation.customer ?? customer), so every request shows the data typed
// for IT — never a stale name/location from a linked old quote/customer. Only
// non-empty snapshot fields override; old requests (no snapshot) are untouched.
type SRContact = { name?: string | null; phone?: string | null; phoneCode?: string | null; governorate?: string | null; wilayat?: string | null };
type SRRow = {
  reqName?: string | null; reqPhone?: string | null; reqPhoneCode?: string | null;
  reqGovernorate?: string | null; reqWilayat?: string | null;
  quotation?: { customer?: SRContact | null } | null; customer?: SRContact | null;
};
function applyRequestContact<T extends SRRow>(r: T): T {
  if (!r.reqName && !r.reqPhone && !r.reqGovernorate && !r.reqWilayat) return r;
  const target = r.quotation?.customer ?? r.customer;
  if (target) {
    if (r.reqName) target.name = r.reqName;
    if (r.reqPhone) target.phone = r.reqPhone;
    if (r.reqPhoneCode) target.phoneCode = r.reqPhoneCode;
    if (r.reqGovernorate) target.governorate = r.reqGovernorate;
    if (r.reqWilayat) target.wilayat = r.reqWilayat;
  }
  return r;
}
const TYPE_TITLE: Record<string, string> = {
  return: "طلب مرتجع جديد 🔄",
  maintenance: "طلب صيانة جديد 🔧",
  completion: "طلب تكملة أعمال جديد 🧰",
};

// Service & returns: available to admin/manager and to the work-orders
// permission (e.g. the driver role).
async function requireManager() {
  const session = await getAuth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const user = session.user as any;
  if (!(await canEditFieldOps(user.role))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

export async function GET(req: NextRequest) {
  const auth = await requireManager();
  if (auth.error) return auth.error;
  try {
    const status = new URL(req.url).searchParams.get("status");
    const where: any = {};
    if (status && ["open", "scheduled", "resolved"].includes(status)) where.status = status;
    const requests = await prisma.serviceRequest.findMany({
      where,
      // Safety cap so the list stays bounded as resolved history grows
      // (open requests sort first, so active work is always included).
      take: 500,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        quotation: {
          select: {
            id: true, quoteNumber: true,
            customer: { select: { name: true, phone: true, phoneCode: true, governorate: true, wilayat: true } },
          },
        },
        customer: { select: { name: true, phone: true, phoneCode: true, governorate: true, wilayat: true } },
      },
    });
    requests.forEach(applyRequestContact);
    return NextResponse.json(requests);
  } catch (e) {
    console.error("API error [/api/service-requests]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireManager();
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const type = TYPES.includes(body.type) ? body.type : "maintenance";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const name = String(body.customerName || "").trim();
    const digits = normalizePhone(String(body.phone || "")).slice(-8);

    let quotationId: string | null = (body.quotationId as string) || null;
    let customerId: string | null = null;

    if (body.mode === "new") {
      // A NEW request is standalone: it stores and shows exactly the data typed
      // for it, and is NEVER linked to an old quotation or shown under an old
      // name — even if the same person already exists. We only keep ONE customer
      // record per phone in the background (reuse-or-create, never modified) to
      // avoid duplicate customers; it does not drive what the request displays.
      const governorate = String(body.governorate || "").trim();
      const wilayat = String(body.wilayat || "").trim();
      if (!name || !digits) return NextResponse.json({ error: await tmsg("الاسم ورقم الهاتف مطلوبان") }, { status: 400 });
      if (!governorate || !wilayat) return NextResponse.json({ error: await tmsg("المحافظة والولاية مطلوبتان") }, { status: 400 });

      const existing = await prisma.customer.findFirst({ where: { phone: { contains: digits }, deletedAt: null }, select: { id: true } });
      if (existing) {
        customerId = existing.id;
      } else {
        const c = await prisma.customer.create({
          data: { name, phone: digits, governorate, wilayat, source: "service", createdBy: auth.user.id },
          select: { id: true },
        });
        customerId = c.id;
      }
    } else if (!quotationId) {
      // Existing customer: find their most recent quotation by name + phone.
      const customerWhere: Record<string, unknown> = {};
      if (digits) customerWhere.phone = { contains: digits };
      if (name) customerWhere.name = { contains: name };
      if (Object.keys(customerWhere).length === 0 && !body.quoteNumber) {
        return NextResponse.json({ error: await tmsg("الاسم أو رقم الهاتف مطلوب") }, { status: 400 });
      }
      if (Object.keys(customerWhere).length > 0) {
        const q = await prisma.quotation.findFirst({ where: { customer: customerWhere }, orderBy: { createdAt: "desc" }, select: { id: true } });
        if (q) quotationId = q.id;
      }
      // Backward-compatible: still accept a raw quote number if one is sent.
      if (!quotationId && body.quoteNumber) {
        const q = await prisma.quotation.findFirst({ where: { quoteNumber: String(body.quoteNumber).trim() }, select: { id: true } });
        if (q) quotationId = q.id;
      }
      if (!quotationId) return NextResponse.json({ error: await tmsg("لم يتم العثور على عميل بهذا الاسم أو رقم الهاتف") }, { status: 404 });
    }

    if (!quotationId && !customerId) return NextResponse.json({ error: "Missing customer" }, { status: 400 });

    const created = await prisma.serviceRequest.create({
      data: {
        quotationId, customerId, type, reason: reason || null, createdBy: auth.user.id,
        // Snapshot the typed contact ONLY for a standalone new request, so it
        // shows its own data. In "existing" mode the typed name may be partial
        // (used to find the customer), so we keep showing the linked customer.
        ...(body.mode === "new" ? {
          reqName: name || null,
          reqPhone: digits || null,
          reqPhoneCode: String(body.phoneCode || "+968"),
          reqGovernorate: String(body.governorate || "").trim() || null,
          reqWilayat: String(body.wilayat || "").trim() || null,
        } : {}),
      },
      include: {
        quotation: { select: { id: true, quoteNumber: true, customer: { select: { name: true, phone: true, phoneCode: true, governorate: true, wilayat: true } } } },
        customer: { select: { name: true, phone: true, phoneCode: true, governorate: true, wilayat: true } },
      },
    });

    applyRequestContact(created);
    const cust = created.quotation?.customer ?? created.customer;
    const ref = created.quotation ? `العرض ${created.quotation.quoteNumber}` : "عميل جديد";
    await logAction(auth.user.id, "create", "service_request", created.id, `${type} for ${created.quotation?.quoteNumber ?? cust?.name ?? "?"}`);
    await notifyAdmins(
      TYPE_TITLE[type] ?? TYPE_TITLE.maintenance,
      `العميل ${cust?.name ?? "?"} — ${ref}`,
      "warning",
      "/service-requests"
    ).catch(() => {});

    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    console.error("API error [/api/service-requests]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
