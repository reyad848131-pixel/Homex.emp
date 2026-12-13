import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { getRolePermissions } from "@/lib/permissions";
import { applyQuoteLocation } from "@/lib/quote-location";
import { quoteDeleteEditorIds, canDeleteQuotes } from "@/lib/quote-delete-access";
import { mergeSheets, computeQuoteSheets } from "@/lib/sheets";
import QuoteDetailClient from "./quote-detail-client";

export const dynamic = "force-dynamic";

// Server component: fetches the quotation (with the same shape the client
// expects) and the couple of settings it needs, then hands them to the client
// component as initial props. This means the page paints with real data on the
// first byte — no loading spinner and no client-side API round-trips on mount.
export default async function QuotationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getAuth();
  const user = session?.user as { id: string; role: string; civilId: string } | undefined;

  // Only roles that can view quotations may open one (they show prices/money).
  // Field roles like driver/photographer are blocked at the URL level.
  const perms = user ? ((await getRolePermissions(user.role).catch(() => [])) as string[]) : [];
  const privileged = !!user && (user.role === "admin" || user.role === "ceo" || user.role === "manager");
  const canViewQuotes = privileged || perms.includes("quotes");
  // Money actions (issue invoice / record payment) — allowed for managers and
  // anyone granted the invoices/payments permission (e.g. an accountant), even
  // after the contract locks.
  const canManageMoney = privileged || perms.includes("invoices") || perms.includes("payments");
  // Who may delete this quotation: the permanent owners + employees designated
  // in Settings.
  const canDelete = user ? canDeleteQuotes(user.civilId, user.id, await quoteDeleteEditorIds()) : false;

  let quotation = user && canViewQuotes
    ? await prisma.quotation.findFirst({
        where: { id },
        include: {
          customer: true,
          employee: { select: { id: true, name: true, civilId: true } },
          items: { include: { category: true }, orderBy: { sortOrder: "asc" } },
          payments: { include: { recorder: { select: { name: true } } }, orderBy: { paidAt: "desc" } },
          invoice: { include: { issuer: { select: { name: true } } } },
        },
      })
    : null;

  // Sales staff may only open their own quotations — mirror the API's rule.
  if (quotation && user?.role === "sales" && quotation.employeeId !== user.id) {
    quotation = null;
  }

  // Overlay this order's own location snapshot onto the customer (see
  // quote-location.ts) so the quote shows the place chosen for THIS order.
  if (quotation) applyQuoteLocation(quotation);

  // Serialize to the exact JSON shape the client interface expects (Dates ->
  // ISO strings), identical to what the /api/quotations/[id] response returns.
  const initialQuote = quotation ? JSON.parse(JSON.stringify(quotation)) : null;

  const settings = await getSettings().catch(() => ({} as Record<string, string>));

  // Internal wood-sheet estimate for this quote (sum over its items, from the
  // central Sheets list). Computed server-side and only passed to internal money
  // managers — never reaches the customer page/PDF.
  let initialSheets = 0;
  if (quotation && canManageMoney) {
    let storedSheets: unknown = {};
    try { storedSheets = JSON.parse(settings.sheets || "{}"); } catch { storedSheets = {}; }
    initialSheets = computeQuoteSheets(quotation.items as any, mergeSheets(storedSheets)).sheets;
  }

  return (
    <QuoteDetailClient
      id={id}
      initialQuote={initialQuote}
      initialSheets={initialSheets}
      initialTerms={settings.terms_conditions || ""}
      initialSelfApprove={settings.allow_self_approve !== "false"}
      initialMe={user ? { id: user.id, role: user.role } : null}
      initialCanManageMoney={canManageMoney}
      initialCanDelete={canDelete}
      initialWaTemplate={settings.wa_template_quote || ""}
      initialWaPdf={settings.wa_template_pdf || ""}
      initialCompany={{ name: settings.company_name || "", phone: settings.company_phone || "" }}
    />
  );
}
