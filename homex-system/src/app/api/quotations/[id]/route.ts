import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { notify, notifyAdmins } from "@/lib/notifications";
import { computeQuoteTotals } from "@/lib/quote-calc";
import { parseBody, updateQuotationItemsSchema } from "@/lib/schemas";
import { roundMoney } from "@/lib/utils";
import { getSetting, getSettings } from "@/lib/settings";
import { isFinanciallyLocked, newTotalBelowPaid, canSetStatus } from "@/lib/quote-rules";
import { userCan, ownScopedOnly } from "@/lib/permissions";
import { quoteDeleteEditorIds, canDeleteQuotes } from "@/lib/quote-delete-access";
import { priceEditorIds, canEditPrice, hasPriceOverride } from "@/lib/price-permission";
import { lockedEditEditorIds, canEditLockedQuote } from "@/lib/locked-edit-access";
import { applyQuoteLocation } from "@/lib/quote-location";
import { tmsg } from "@/lib/i18n-server";

const VALID_STATUSES = ["draft", "pending", "approved", "declined", "revised"];

// Find another order already on the work board, for the SAME customer (matched
// by phone — the most reliable key), that is still in work (not ready/delivered,
// not deleted). Used at contract time to offer "merge into that month" vs. keep
// the new order separate. findFirst respects the global soft-delete filter.
async function findActiveBoardSibling(currentId: string, customerId: string) {
  const cust = await prisma.customer.findFirst({ where: { id: customerId }, select: { phone: true } });
  if (!cust?.phone) return null;
  return prisma.quotation.findFirst({
    where: {
      id: { not: currentId },
      // "On the board" is defined by having a delivery date; boardMonth may be
      // null on legacy orders until the board is first opened (lazy backfill),
      // so don't require it here or those siblings would be missed.
      deliveryDate: { not: null },
      // Offer merge for any order still on the board, INCLUDING "ready for
      // delivery" — only a fully DELIVERED order is excluded (it's finished, so
      // a new order for that customer must be separate).
      workStatus: { not: "delivered" },
      customer: { phone: cust.phone },
    },
    orderBy: { boardMonth: "desc" },
    select: {
      id: true, quoteNumber: true, boardMonth: true, deliveryDate: true, workStatus: true,
      customer: { select: { name: true, governorate: true, wilayat: true } },
    },
  });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = session.user as any;
    const { id } = await params;

    // Quotations expose prices — only roles with quote access may read one.
    const privileged = user.role === "admin" || user.role === "ceo" || user.role === "manager";
    if (!(privileged || (await userCan(user.role, "quotes")))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const quotation = await prisma.quotation.findFirst({
      where: { id },
      include: {
        customer: true,
        employee: { select: { id: true, name: true, civilId: true } },
        items: { include: { category: true }, orderBy: { sortOrder: "asc" } },
        payments: { include: { recorder: { select: { name: true } } }, orderBy: { paidAt: "desc" } },
        invoice: { include: { issuer: { select: { name: true } } } },
      },
    });

    if (!quotation) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if ((await ownScopedOnly(user.role)) && quotation.employeeId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    applyQuoteLocation(quotation);
    return NextResponse.json(quotation);
  } catch (e) {
    console.error("API error [/api/quotations/[id]]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = session.user as any;
    const { id } = await params;
    const body = await req.json();

    const quotation = await prisma.quotation.findFirst({
      where: { id },
      include: { invoice: { select: { id: true } }, _count: { select: { payments: true } } },
    });
    if (!quotation) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if ((await ownScopedOnly(user.role)) && quotation.employeeId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const isManager = (user.role === "admin" || user.role === "ceo") || user.role === "manager";
    // Who may edit a LOCKED quote's items/prices: the manager roles, plus any
    // employee the owners designate in Settings (e.g. the accountant).
    const lockedEditors = await lockedEditEditorIds().catch(() => [] as string[]);
    const canEditLocked = canEditLockedQuote(user.role, user.id, lockedEditors);
    const locked = isFinanciallyLocked(quotation);

    // Hidden additional-fee settings, applied to every server-side recompute
    // below so an edit keeps (or drops) the fee exactly as a fresh create would.
    const feeCfg = await getSettings();
    const feeOpts = {
      additionalFeeAmount: parseFloat(feeCfg.additional_fee_amount || "0") || 0,
      additionalFeeThreshold: parseFloat(feeCfg.additional_fee_threshold || "0") || 0,
    };

    // Convert an approved quote into a confirmed contract: lock it (status
    // "accepted") and push it onto the work board with the agreed delivery date.
    if (body.action === "contract") {
      if (quotation.status !== "approved") {
        return NextResponse.json({ error: await tmsg("يجب اعتماد العرض أولاً قبل تحويله لعقد") }, { status: 400 });
      }
      if (!body.deliveryDate) {
        return NextResponse.json({ error: await tmsg("تاريخ التسليم مطلوب") }, { status: 400 });
      }
      // Concurrent-order detection: does the SAME customer (matched by phone)
      // already have another order ON the board that is still in work (not yet
      // ready / delivered, not deleted)? If so, and the UI hasn't yet chosen how
      // to handle it, ask it to pick merge-into-that-month vs. a separate order.
      const mode = body.boardMode === "merge" || body.boardMode === "separate" ? body.boardMode : null;
      if (!mode) {
        const sibling = await findActiveBoardSibling(id, quotation.customerId);
        if (sibling) return NextResponse.json({ code: "duplicate_on_board", existing: sibling }, { status: 409 });
      }
      // Default: a fresh, independent order entering the board under this month.
      let boardMonth = new Date();
      let boardGroupId: string | null = null;
      if (mode === "merge" && body.mergeWith) {
        const primary = await prisma.quotation.findFirst({
          where: { id: String(body.mergeWith) },
          select: { id: true, boardMonth: true, boardGroupId: true, contractedAt: true, createdAt: true },
        });
        if (primary) {
          // Sit this order under the primary's frozen month, in the same group.
          // If the primary's boardMonth wasn't backfilled yet, derive it (and
          // persist it) so BOTH orders share the exact same month bucket and
          // actually cluster together on the board.
          const primMonth = primary.boardMonth ?? primary.contractedAt ?? primary.createdAt;
          boardMonth = primMonth;
          boardGroupId = primary.boardGroupId ?? primary.id;
          const patch: { boardGroupId?: string; boardMonth?: Date } = {};
          if (!primary.boardGroupId) patch.boardGroupId = boardGroupId;
          if (!primary.boardMonth) patch.boardMonth = primMonth;
          if (Object.keys(patch).length) {
            await prisma.quotation.update({ where: { id: primary.id }, data: patch });
          }
        }
      }
      const updated = await prisma.quotation.update({
        where: { id },
        data: {
          status: "accepted",
          contractedAt: new Date(),
          // Freeze the board-entry month now so the order stays under this month
          // on the work board regardless of how its delivery date later moves.
          boardMonth,
          boardGroupId,
          deliveryDate: new Date(body.deliveryDate),
          deliveryTime: body.deliveryTime || null,
          deliveryDateEstimated: false,
          ...(quotation.workStatus ? {} : { workStatus: "needs_preparation" }),
        },
        include: { customer: true },
      });
      await logAction(user.id, "contract", "quotation", id, `converted to contract; delivery ${body.deliveryDate}`);
      await notifyAdmins(
        "تحويل إلى عقد 📄",
        `حوّل ${user.name} العرض ${updated.quoteNumber} إلى عقد — التسليم ${body.deliveryDate}`,
        "success",
        `/quotations/${id}`
      ).catch(() => {});
      return NextResponse.json(updated);
    }

    // A quotation is financially frozen once it is invoiced, has payments, or
    // the customer accepted it. Sales can never touch a locked quote; a
    // manager/admin may override it (e.g. the customer requested a change) but
    // must supply a justification, and the new total can't drop below what the
    // customer already paid.
    if (body.items && locked) {
      if (!canEditLocked) {
        return NextResponse.json(
          { error: await tmsg("لا يمكن تعديل بنود عرض معتمد أو مفوتر أو له دفعات"), code: "locked" },
          { status: 409 }
        );
      }
      if (!body.editReason || !String(body.editReason).trim()) {
        return NextResponse.json({ error: await tmsg("سبب التعديل مطلوب لتعديل عرض مفوتر"), code: "reason_required" }, { status: 400 });
      }
      const paidAgg = await prisma.payment.aggregate({ where: { quotationId: id }, _sum: { amount: true } });
      const paid = roundMoney(paidAgg._sum.amount || 0);
      const newTotals = computeQuoteTotals(
        body.items,
        body.vatRate ?? quotation.vatRate ?? 0.05,
        body.advancePct ?? quotation.advancePct ?? 15,
        { discountAmount: body.discountAmount ?? 0, advanceAmount: body.advanceAmount ?? null, ...feeOpts },
      );
      if (newTotalBelowPaid(newTotals.total, paid, quotation.total)) {
        return NextResponse.json(
          { error: `الإجمالي الجديد (${roundMoney(newTotals.total).toFixed(3)}) أقل من المبلغ المدفوع (${paid.toFixed(3)})`, code: "below_paid" },
          { status: 400 }
        );
      }
    }

    if (body.status) {
      if (!VALID_STATUSES.includes(body.status)) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      }
      // Default ON (unset = enabled) so behavior is unchanged until an admin
      // explicitly turns self-approval off to require manager approval.
      const selfApprove = (await getSetting("allow_self_approve", "true")) !== "false";
      const decision = canSetStatus({ role: user.role, status: body.status, selfApprove });
      if (!decision.ok) {
        return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
      }
    }

    if (body.items) {
      const parsed = parseBody(updateQuotationItemsSchema, body);
      if (!parsed.ok) return NextResponse.json({ error: parsed.error, code: "invalid" }, { status: 400 });

      // Price-edit permission: non-editors may only submit approved prices.
      {
        const editorIds = await priceEditorIds().catch(() => [] as string[]);
        if (!canEditPrice(user.civilId, user.id, editorIds) && hasPriceOverride(body.items as any)) {
          return NextResponse.json({ error: await tmsg("غير مصرّح بتعديل الأسعار — الأسعار المعتمدة فقط"), code: "price_locked" }, { status: 403 });
        }
      }

      // Curtain counts are unrestricted on edit too — any number is allowed
      // (no wilayat minimum enforced).

      const result = await prisma.$transaction(async (tx) => {
        await tx.quoteItem.deleteMany({ where: { quotationId: id } });

        // Recompute every monetary field server-side — never trust client totals.
        const totals = computeQuoteTotals(
          body.items,
          body.vatRate ?? quotation.vatRate ?? 0.05,
          body.advancePct ?? quotation.advancePct ?? 15,
          { discountAmount: body.discountAmount ?? 0, advanceAmount: body.advanceAmount ?? null, ...feeOpts },
        );

        if (body.customer && body.customerId) {
          // Identity (name/phone) belongs to the shared customer record; the
          // LOCATION belongs to THIS order only (snapshot on the quotation
          // below) so other orders of the same person aren't changed.
          await tx.customer.update({
            where: { id: body.customerId },
            data: {
              name: body.customer.name,
              phone: body.customer.phone,
              phoneCode: body.customer.phoneCode || "+968",
            },
          });
        }

        return tx.quotation.update({
          where: { id },
          data: {
            ...(body.customer ? {
              governorate: body.customer.governorate || null,
              wilayat: body.customer.wilayat || null,
              ...(body.customer.address !== undefined ? { address: body.customer.address || null } : {}),
            } : {}),
            subtotal: totals.subtotal,
            discountType: "amount",
            discountValue: totals.discountAmount,
            discountAmount: totals.discountAmount,
            vatRate: totals.vatRate,
            vatAmount: totals.vatAmount,
            additionalFee: totals.additionalFee,
            total: totals.total,
            advancePct: totals.advancePct,
            advanceAmount: totals.advanceAmount,
            advanceIsFixed: totals.advanceIsFixed,
            notes: body.notes,
            customerId: body.customerId,
            ...(locked && canEditLocked ? {
              managerEditNote: String(body.editReason).trim(),
              managerEditedAt: new Date(),
            } : {}),
            ...(body.deliveryDate !== undefined ? {
              deliveryDate: body.deliveryDate ? new Date(body.deliveryDate) : null,
              deliveryTime: body.deliveryDate ? (body.deliveryTime || null) : null,
              // A date saved from the edit screen is a manual confirmation, so
              // it's no longer an import estimate.
              deliveryDateEstimated: false,
              ...(body.deliveryDate && !quotation.workStatus ? { workStatus: "needs_preparation" } : {}),
            } : {}),
            items: {
              create: totals.items.map((item) => ({
                categoryId: item.categoryId,
                description: item.description,
                details: item.details,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                extras: item.extras,
                lineTotal: item.lineTotal,
                sortOrder: item.sortOrder,
              })),
            },
          },
          include: { customer: true, items: { include: { category: true } } },
        });
      });

      if (locked && canEditLocked) {
        await logAction(user.id, "manager_override_edit", "quotation", id, String(body.editReason).trim());
        // Tell the quote owner their (locked) quotation was changed by a manager.
        if (result.employeeId !== user.id) {
          await notify(
            result.employeeId,
            "تعديل على عرض مقفل",
            `عدّل ${user.name} عرض السعر ${result.quoteNumber} بعد الفوترة/الدفع — السبب: "${String(body.editReason).trim()}"`,
            "warning",
            `/quotations/${id}`
          ).catch(() => {});
        }
      } else {
        await logAction(user.id, "update", "quotation", id, "full_edit");
      }
      return NextResponse.json(result);
    }

    const allowedFields: Record<string, any> = {};
    if (body.status) allowedFields.status = body.status;
    // Re-arm the follow-up nudge whenever a quote is (re)sent for review.
    if (body.status === "pending") allowedFields.followUpNotified = false;
    if (body.notes !== undefined) allowedFields.notes = body.notes;
    if (body.statusComment !== undefined) allowedFields.statusComment = body.statusComment;

    // Lightweight delivery-date save (no item changes). Lets the rep set/adjust
    // the delivery date on an accepted order so it flows into Work Orders.
    // Allowed even on a locked quote — it doesn't touch prices or items.
    if (body.deliveryDate !== undefined) {
      allowedFields.deliveryDate = body.deliveryDate ? new Date(body.deliveryDate) : null;
      allowedFields.deliveryTime = body.deliveryDate ? (body.deliveryTime || null) : null;
      allowedFields.deliveryDateEstimated = false;
      if (body.deliveryDate && !quotation.workStatus) allowedFields.workStatus = "needs_preparation";
    }

    if (body.status === "revised") {
      allowedFields.status = "revised";
      if (body.statusComment) allowedFields.statusComment = body.statusComment;
    }

    // Customer-info-only save (e.g. fixing a mistyped name on an imported
    // order) — updates the linked customer without requiring any item changes.
    // Doesn't touch prices, so it's allowed even on a financially locked quote.
    if (body.customer && body.customerId && !body.items) {
      const c = body.customer;
      if (!c.name || !String(c.name).trim()) {
        return NextResponse.json({ error: await tmsg("اسم الزبون مطلوب") }, { status: 400 });
      }
      // Identity (name/phone) → shared customer record. Location → THIS order's
      // snapshot only, so other orders of the same person stay unchanged.
      await prisma.customer.update({
        where: { id: body.customerId },
        data: {
          name: String(c.name).trim(),
          ...(c.phone !== undefined ? { phone: c.phone } : {}),
          ...(c.phoneCode !== undefined ? { phoneCode: c.phoneCode || "+968" } : {}),
        },
      });
      if (c.governorate !== undefined || c.wilayat !== undefined || c.address !== undefined) {
        await prisma.quotation.update({
          where: { id },
          data: {
            ...(c.governorate !== undefined ? { governorate: c.governorate || null } : {}),
            ...(c.wilayat !== undefined ? { wilayat: c.wilayat || null } : {}),
            ...(c.address !== undefined ? { address: c.address || null } : {}),
          },
        });
      }
      await logAction(user.id, "update", "customer", body.customerId, "customer_info_edit");
    }

    // Pricing / advance / discount save WITHOUT re-sending items (the quick
    // "save customer data" button on the edit page). Totals are recomputed
    // server-side from the EXISTING items using the new VAT / advance / discount,
    // so money is never trusted from the client. On a locked quote the edit
    // reason is adopted automatically (typed one if given, else a default) so
    // there's still an audit trail without the extra step.
    const hasPricing = !body.items && (body.vatRate !== undefined || body.advancePct !== undefined || body.discountAmount !== undefined || body.advanceAmount !== undefined);
    if (hasPricing) {
      const existing = await prisma.quoteItem.findMany({ where: { quotationId: id }, orderBy: { sortOrder: "asc" } });
      const totals = computeQuoteTotals(
        existing.map((it) => ({ categoryId: it.categoryId, quantity: it.quantity, unitPrice: it.unitPrice, extras: it.extras, description: it.description })),
        body.vatRate ?? quotation.vatRate ?? 0.05,
        body.advancePct ?? quotation.advancePct ?? 15,
        {
          discountAmount: body.discountAmount ?? quotation.discountAmount ?? 0,
          advanceAmount: body.advanceAmount !== undefined ? body.advanceAmount : (quotation.advanceIsFixed ? quotation.advanceAmount : null),
          ...feeOpts,
        },
      );
      if (locked) {
        const paidAgg = await prisma.payment.aggregate({ where: { quotationId: id }, _sum: { amount: true } });
        const paid = roundMoney(paidAgg._sum.amount || 0);
        if (newTotalBelowPaid(totals.total, paid, quotation.total)) {
          return NextResponse.json({ error: `الإجمالي الجديد (${roundMoney(totals.total).toFixed(3)}) أقل من المبلغ المدفوع (${paid.toFixed(3)})`, code: "below_paid" }, { status: 400 });
        }
        allowedFields.managerEditNote = (typeof body.editReason === "string" && body.editReason.trim()) ? body.editReason.trim() : "تعديل الأسعار من صفحة بيانات الزبون";
        allowedFields.managerEditedAt = new Date();
      }
      allowedFields.subtotal = totals.subtotal;
      allowedFields.discountType = "amount";
      allowedFields.discountValue = totals.discountAmount;
      allowedFields.discountAmount = totals.discountAmount;
      allowedFields.vatRate = totals.vatRate;
      allowedFields.vatAmount = totals.vatAmount;
      allowedFields.additionalFee = totals.additionalFee;
      allowedFields.total = totals.total;
      allowedFields.advancePct = totals.advancePct;
      allowedFields.advanceAmount = totals.advanceAmount;
      allowedFields.advanceIsFixed = totals.advanceIsFixed;
    }

    const updated = await prisma.quotation.update({
      where: { id },
      data: allowedFields,
      include: { customer: true, items: { include: { category: true } } },
    });

    if (body.status) {
      await logAction(user.id, "status_change", "quotation", id, JSON.stringify({ to: body.status, comment: body.statusComment || null }));

      const statusLabels: Record<string, string> = {
        pending: "قيد المراجعة",
        approved: "معتمد",
        declined: "مرفوض",
        revised: "مُعاد للتعديل",
      };
      const label = statusLabels[body.status] || body.status;
      const link = `/quotations/${id}`;

      if (body.status === "approved") {
        // Employees approve their own quotes now — let managers/admins know.
        await notifyAdmins("عرض سعر معتمد", `اعتمد ${user.name} عرض السعر ${updated.quoteNumber}`, "success", link);
      } else if (body.status === "declined") {
        const comment = body.statusComment ? ` — "${body.statusComment}"` : "";
        await notify(updated.employeeId, "عرض السعر مرفوض", `تم رفض عرض السعر ${updated.quoteNumber}${comment}`, "error", link);
      } else if (body.status === "revised") {
        const comment = body.statusComment ? ` — "${body.statusComment}"` : "";
        await notify(updated.employeeId, "عرض السعر مُعاد للتعديل", `تم إعادة عرض السعر ${updated.quoteNumber} لك للتعديل${comment}`, "warning", link);
      }
    }

    return NextResponse.json(updated);
  } catch (e) {
    console.error("API error [/api/quotations/[id]]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = session.user as any;
    const { id } = await params;

    const quotation = await prisma.quotation.findFirst({
      where: { id },
      include: { invoice: { select: { id: true } }, _count: { select: { payments: true } } },
    });
    if (!quotation) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // Deleting a quotation is a privileged action: the two permanent owners
    // (Riyad / Salim) always, plus any employee designated in Settings. Everyone
    // else is refused — "لا أحد يحذف إلا بإذن".
    const deleteEditors = await quoteDeleteEditorIds();
    if (!canDeleteQuotes(user.civilId, user.id, deleteEditors)) {
      return NextResponse.json(
        { error: await tmsg("ليس لديك صلاحية حذف العروض"), code: "not_allowed" },
        { status: 403 }
      );
    }

    // A formal invoice locks the quote — removing it would break invoice records
    // / numbering. Recorded advance payments no longer block deletion: an
    // authorised deleter may remove an accepted order (e.g. off the work board),
    // which soft-deletes it and its payments to Trash (recoverable), with a clear
    // warning shown in the UI first.
    if (quotation.invoice) {
      return NextResponse.json(
        { error: await tmsg("لا يمكن حذف عرض صدرت له فاتورة — ألغِ الفاتورة أولاً"), code: "invoiced" },
        { status: 409 }
      );
    }

    // Optional reason for the audit trail (who deleted and why).
    const body = await req.json().catch(() => ({} as any));
    const reason = typeof body?.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 300) : null;

    // Soft delete: move to Trash instead of removing (recoverable). The global
    // soft-delete filter drops it from إدارة الأعمال and every list immediately.
    await prisma.quotation.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: user.id } });
    await logAction(user.id, "delete", "quotation", id, reason ? JSON.stringify({ reason }) : undefined);
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("API error [/api/quotations/[id]]:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
