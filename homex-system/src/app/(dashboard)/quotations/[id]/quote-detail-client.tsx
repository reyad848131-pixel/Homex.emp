"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { STATUS_MAP } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { displayName } from "@/lib/translit";
import { useToast } from "@/components/toast";
import { normalizeNumeric } from "@/components/quote-builders";
import { SignaturePad } from "@/components/signature-pad";
import { renderWaTemplate, waLinkFor, DEFAULT_WA_QUOTE, DEFAULT_WA_PDF } from "@/lib/wa";
import {
  ArrowRight, Printer, Trash2, CheckCircle, XCircle, Send,
  Clock, FileText, User, MapPin, Phone, Pencil, Download, Copy, MessageCircle, CalendarDays,
  CreditCard, Plus, Banknote, RotateCcw, Receipt, MessageSquare, AlertCircle, Share2, Users,
  Lock, SquareStack,
} from "lucide-react";
import Link from "next/link";
import { govLabel, wilayatLabel } from "@/lib/oman-locations-i18n";

interface QuotationDetail {
  id: string;
  quoteNumber: string;
  originalNumber?: string | null;
  status: string;
  statusComment: string | null;
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  additionalFee: number;
  discountAmount: number;
  total: number;
  advancePct: number;
  advanceAmount: number;
  advanceIsFixed: boolean;
  notes: string | null;
  managerEditNote: string | null;
  managerEditedAt: string | null;
  signatureData: string | null;
  signerName: string | null;
  signedAt: string | null;
  validUntil: string | null;
  deliveryDate: string | null;
  deliveryTime: string | null;
  createdAt: string;
  customer: { name: string; phone: string; phoneCode: string; governorate: string; wilayat: string; address: string | null };
  employee: { id: string; name: string; civilId: string };
  items: Array<{
    id: string;
    description: string;
    quantity: number;
    unitPrice: number;
    extras: number;
    lineTotal: number;
    category: { nameAr: string; nameEn: string };
  }>;
  payments: Array<{
    id: string;
    amount: number;
    method: string;
    reference: string | null;
    notes: string | null;
    paidAt: string;
    recorder: { name: string };
  }>;
  invoice: {
    id: string;
    invoiceNumber: string;
    issuedAt: string;
    issuer: { name: string };
  } | null;
}

const STATUS_KEYS: Record<string, TranslationKey> = {
  draft: "statusDraft",
  pending: "statusPending",
  approved: "statusApproved",
  sent: "statusSent",
  accepted: "statusAccepted",
  revised: "statusRevised",
  declined: "statusDeclined",
  cancelled: "statusCancelled",
};

const PAYMENT_METHOD_KEYS: Record<string, TranslationKey> = {
  cash: "cash",
  bank_transfer: "bankTransfer",
  cheque: "cheque",
  card: "card",
  financing: "financing",
};

export default function QuoteDetailClient({
  id,
  initialQuote,
  initialSheets = 0,
  initialTerms,
  initialSelfApprove,
  initialMe,
  initialCanManageMoney = false,
  initialCanDelete = false,
  initialWaTemplate = "",
  initialWaPdf = "",
  initialCompany = { name: "", phone: "" },
}: {
  id: string;
  initialQuote: QuotationDetail | null;
  initialSheets?: number;
  initialTerms: string;
  initialSelfApprove: boolean;
  initialMe: { id: string; role: string } | null;
  initialCanManageMoney?: boolean;
  initialCanDelete?: boolean;
  initialWaTemplate?: string;
  initialWaPdf?: string;
  initialCompany?: { name: string; phone: string };
}) {
  const router = useRouter();
  const { t, locale, dateLocale } = useI18n();
  const toast = useToast();
  // Initial data is provided by the server (SSR) so the page renders instantly
  // with no loading spinner and no client round-trips. Mutations below patch
  // this state locally, so no re-fetch on mount is needed.
  const [q, setQ] = useState<QuotationDetail | null>(initialQuote);
  const [terms, setTerms] = useState(initialTerms);
  const [showPayForm, setShowPayForm] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [paying, setPaying] = useState(false);
  const [deletingPayId, setDeletingPayId] = useState<string | null>(null);
  const [showStatusDialog, setShowStatusDialog] = useState<"approved" | "declined" | "revised" | null>(null);
  const [statusComment, setStatusComment] = useState("");
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [me] = useState<{ id: string; role: string } | null>(initialMe);
  const [selfApprove] = useState(initialSelfApprove);
  const [shareUrl, setShareUrl] = useState("");
  const [sharing, setSharing] = useState(false);
  // Pending flags so action buttons respond instantly (spinner + disabled) on
  // click instead of appearing frozen while the server request is in flight.
  const [statusBusy, setStatusBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [duplicating, setDuplicating] = useState(false);
  // Per-order activity log (audit trail for this quotation).
  const [showActivity, setShowActivity] = useState(false);
  const [activity, setActivity] = useState<Array<{ id: string; action: string; details: string | null; by: string; at: string }> | null>(null);
  // Reassign-to-another-customer modal state.
  const [showReassign, setShowReassign] = useState(false);
  const [reassignBusy, setReassignBusy] = useState(false);
  const [reassignSearch, setReassignSearch] = useState("");
  const [reassignResults, setReassignResults] = useState<Array<{ id: string; name: string; phone: string; governorate: string }>>([]);
  const [reassignMode, setReassignMode] = useState<"existing" | "new">("existing");
  const [newCust, setNewCust] = useState({ name: "", phone: "", governorate: "", wilayat: "" });
  const [whatsapping, setWhatsapping] = useState(false);
  // WhatsApp action menu: choose the approval message or send the PDF file.
  const [waMenu, setWaMenu] = useState(false);
  const [sendingPdf, setSendingPdf] = useState(false);
  // Generated PDF held for a fresh user tap — iOS only opens the share sheet
  // from a direct gesture, and building the PDF takes a moment, so we split it
  // into "prepare" then "share".
  const [pdfShare, setPdfShare] = useState<{ blob: Blob; fileName: string; caption: string } | null>(null);
  // Convert-to-contract dialog: captures the agreed delivery date/time.
  const [showContract, setShowContract] = useState(false);
  const [contractDate, setContractDate] = useState("");
  const [contractTime, setContractTime] = useState("");
  const [contractBusy, setContractBusy] = useState(false);
  // Concurrent-order prompt: when the same customer already has an active order
  // on the board, we ask whether to merge the new one into that month or keep it
  // separate. Holds the existing sibling returned by the server (409).
  const [dupSibling, setDupSibling] = useState<{
    id: string; quoteNumber: string; boardMonth: string | null; deliveryDate: string | null;
    workStatus: string | null; customer: { name: string; governorate: string | null; wilayat: string | null } | null;
  } | null>(null);
  // How many deliveries are already scheduled on the chosen date (availability
  // hint). null = unknown / not loaded (or the user can't see the board).
  const [dayCount, setDayCount] = useState<number | null>(null);

  const fmtCur = (n: number) => `${n.toFixed(3)} ${t("omr")}`;

  // Keep `terms` in sync if the server value changes across navigations.
  useEffect(() => { setTerms(initialTerms); }, [initialTerms]);

  // Load the number of deliveries already scheduled on the chosen date, so the
  // user can pick a free slot. Silently ignored if they can't see the board.
  useEffect(() => {
    if (!showContract || !contractDate) { setDayCount(null); return; }
    let cancelled = false;
    fetch(`/api/work-orders?deliveryFrom=${contractDate}&deliveryTo=${contractDate}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setDayCount(d && Array.isArray(d.quotations) ? d.quotations.length : null); })
      .catch(() => { if (!cancelled) setDayCount(null); });
    return () => { cancelled = true; };
  }, [showContract, contractDate, id]);

  const convertToContract = async (boardMode?: "merge" | "separate", mergeWith?: string) => {
    if (!contractDate) { toast.error(t("contractDateRequired")); return; }
    if (contractBusy) return;
    setContractBusy(true);
    try {
      const res = await fetch(`/api/quotations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "contract", deliveryDate: contractDate, deliveryTime: contractTime || null,
          ...(boardMode ? { boardMode, mergeWith } : {}),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setQ((prev) => prev ? { ...prev, status: "accepted", deliveryDate: data.deliveryDate, deliveryTime: data.deliveryTime } : prev);
        setShowContract(false);
        setDupSibling(null);
        toast.success(t("contractCreated"));
        router.refresh();
      } else {
        const err = await res.json().catch(() => ({}));
        // The customer already has an active order on the board — let the user
        // decide: merge into that month beside it, or keep this one separate.
        if (res.status === 409 && err.code === "duplicate_on_board" && err.existing) {
          setDupSibling(err.existing);
        } else {
          toast.error(err.error || t("operationFailed"));
        }
      }
    } catch {
      toast.error(t("serverConnectionError"));
    } finally {
      setContractBusy(false);
    }
  };

  const updateStatus = async (status: string, comment?: string) => {
    if (statusBusy) return;
    setStatusBusy(true);
    try {
      const res = await fetch(`/api/quotations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, statusComment: comment || null }),
      });
      if (res.ok) {
        const data = await res.json();
        setQ((prev) => prev ? { ...prev, status: data.status, statusComment: data.statusComment } : prev);
        setShowStatusDialog(null);
        setStatusComment("");
        toast.success(t("statusUpdatedSuccess"));
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || t("operationFailed"));
      }
    } catch {
      toast.error(t("serverConnectionError"));
    } finally {
      setStatusBusy(false);
    }
  };

  const handleCreateInvoice = async () => {
    if (!q) return;
    setCreatingInvoice(true);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotationId: q.id }),
      });
      if (res.ok) {
        const invoice = await res.json();
        setQ((prev) => prev ? { ...prev, invoice: { ...invoice, issuer: { name: "" } } } : prev);
        toast.success(t("invoiceIssuedSuccess"));
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || t("operationFailed"));
      }
    } catch {
      toast.error(t("serverConnectionError"));
    } finally { setCreatingInvoice(false); }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/quotations/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: deleteReason.trim() || undefined }),
      });
      if (res.ok) {
        toast.success(t("deletedSuccess"));
        router.push("/quotations");
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || t("deleteFailed"));
        setShowDeleteModal(false);
        setDeleting(false);
      }
    } catch {
      toast.error(t("serverConnectionError"));
      setDeleting(false);
    }
  };

  const handlePrint = () => window.print();

  const handleDuplicate = async () => {
    if (!q || duplicating) return;
    setDuplicating(true);
    try {
      const res = await fetch(`/api/quotations/${id}/duplicate`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        router.push(`/quotations/${data.id}/edit`);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || t("operationFailed"));
        setDuplicating(false);
      }
    } catch {
      toast.error(t("serverConnectionError"));
      setDuplicating(false);
    }
  };

  // Generate (once) and return the public customer link.
  const ensureShareUrl = async () => {
    if (shareUrl) return shareUrl;
    const res = await fetch(`/api/quotations/${id}/share`, { method: "POST" });
    const data = await res.json();
    const url = `${window.location.origin}/q/${data.token}`;
    setShareUrl(url);
    return url;
  };

  const handleShare = async () => {
    setSharing(true);
    try { await ensureShareUrl(); } catch { toast.error(t("operationFailed")); }
    finally { setSharing(false); }
  };

  const handleWhatsApp = async () => {
    if (!q || whatsapping) return;
    setWhatsapping(true);
    let link = "";
    try { link = await ensureShareUrl(); } catch { /* fall back to summary only */ }
    setWhatsapping(false);
    // Use the company's editable template when set, else a sensible default.
    const message = renderWaTemplate(initialWaTemplate || DEFAULT_WA_QUOTE, {
      customer: q.customer.name,
      number: q.quoteNumber,
      total: fmtCur(q.total),
      advance: fmtCur(q.advanceAmount),
      advancePct: String(q.advancePct),
      link,
      company: initialCompany.name,
      companyPhone: initialCompany.phone,
    });
    window.open(waLinkFor(q.customer.phoneCode || "+968", q.customer.phone, message), "_blank");
  };

  // Build a real PDF file in the browser and hand it to the native share sheet
  // (attaches an actual PDF in WhatsApp on iPad/mobile). File name = quote
  // number + customer name. Falls back to a download where file-share isn't
  // supported (most desktops).
  const handleSendPdf = async (viaWhatsApp = false) => {
    if (!q || sendingPdf) return;
    setWaMenu(false);
    // On desktop we can't attach a file to WhatsApp Web automatically, so the
    // "send PDF via WhatsApp" flow opens the customer's chat (caption ready) and
    // downloads the file to attach. Reserve the WhatsApp tab NOW, inside the
    // click, so the popup blocker doesn't kill it after the async PDF render.
    const waWin = viaWhatsApp ? window.open("", "_blank") : null;
    setSendingPdf(true);
    try {
      const { buildQuotationPdfBlob, preferShareSheet, sharePdf } = await import("@/lib/share-pdf");
      const blob = await buildQuotationPdfBlob(q.id);
      const fileName = `${q.quoteNumber} - ${displayName(q.customer.name, locale)}`;
      // PDF caption — editable from Settings (wa_template_pdf), else the default.
      const caption = renderWaTemplate(initialWaPdf || DEFAULT_WA_PDF, {
        customer: q.customer.name,
        number: q.quoteNumber,
        total: fmtCur(q.total),
        advance: fmtCur(q.advanceAmount),
        advancePct: String(q.advancePct),
        company: initialCompany.name,
        companyPhone: initialCompany.phone,
      });
      if (preferShareSheet()) {
        // iPad / iPhone PWA: a direct download won't save, so present the
        // one-tap native share sheet, which can hand the file straight to
        // WhatsApp — no web tab needed.
        waWin?.close();
        setPdfShare({ blob, fileName, caption });
      } else {
        // Desktop (and Android): save the file to Downloads.
        await sharePdf(blob, fileName, caption);
        if (viaWhatsApp) {
          // Open WhatsApp with the chat + caption ready; attach the downloaded
          // file and the pre-filled text becomes its caption.
          const waUrl = waLinkFor(q.customer.phoneCode || "+968", q.customer.phone, caption);
          if (waWin) waWin.location.href = waUrl;
          else window.open(waUrl, "_blank"); // reserved tab was blocked; best effort
          toast.success(t("pdfDownloaded"));
        } else {
          toast.success(t("pdfSaved"));
        }
      }
    } catch (e) {
      waWin?.close();
      const err = e as Error;
      if (err?.name !== "AbortError") toast.error(`${t("pdfShareFailed")}: ${err?.message || ""}`.slice(0, 200));
    } finally {
      setSendingPdf(false);
    }
  };

  // Second step: open the share sheet from the user's tap (fresh gesture).
  const doSharePdf = async () => {
    if (!pdfShare) return;
    try {
      const { sharePdf } = await import("@/lib/share-pdf");
      const how = await sharePdf(pdfShare.blob, pdfShare.fileName, pdfShare.caption);
      if (how === "downloaded") toast.success(t("pdfDownloaded"));
      setPdfShare(null);
    } catch (e) {
      // Keep the sheet open on a real failure so they can retry; ignore cancels.
      if ((e as Error)?.name !== "AbortError") toast.error(t("pdfShareFailed"));
      else setPdfShare(null);
    }
  };

  const handleAddPayment = async () => {
    if (!q || !payAmount || Number(payAmount) <= 0) return;
    setPaying(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quotationId: q.id,
          amount: Number(payAmount),
          method: payMethod,
          reference: payRef || null,
          notes: payNotes || null,
        }),
      });
      if (res.ok) {
        const payment = await res.json();
        setQ((prev) => prev ? { ...prev, payments: [payment, ...prev.payments] } : prev);
        setPayAmount("");
        setPayRef("");
        setPayNotes("");
        setShowPayForm(false);
        toast.success(t("paymentAddedSuccess"));
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || t("operationFailed"));
      }
    } catch {
      toast.error(t("serverConnectionError"));
    } finally { setPaying(false); }
  };

  // Delete a mistaken / duplicated payment (managers + accountant). Confirmed
  // first, and the deletion is recorded server-side in the activity log.
  const handleDeletePayment = async (id: string) => {
    if (!q) return;
    if (!confirm(t("qdDeletePaymentConfirm"))) return;
    setDeletingPayId(id);
    try {
      const res = await fetch(`/api/payments/${id}`, { method: "DELETE" });
      if (res.ok) {
        setQ((prev) => prev ? { ...prev, payments: prev.payments.filter((p) => p.id !== id) } : prev);
        toast.success(t("qdPaymentDeleted"));
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || t("operationFailed"));
      }
    } catch {
      toast.error(t("serverConnectionError"));
    } finally { setDeletingPayId(null); }
  };

  if (!q) return <div className="text-center py-20 text-red-500">{t("quoteNotFound")}</div>;

  const status = STATUS_MAP[q.status] || STATUS_MAP.draft;
  const statusLabel = STATUS_KEYS[q.status] ? t(STATUS_KEYS[q.status]) : status.label;

  // Financial permissions: after the contract locks (signed / invoiced / paid /
  // accepted) only managers may record payments or issue invoices; before lock
  // the quote owner may too.
  const isManager = me?.role === "admin" || me?.role === "manager" || me?.role === "ceo";
  // Who may delete a quotation from inside it — decided server-side from the base
  // roles plus employees designated in Settings.
  const canDeleteQuote = initialCanDelete;
  const isOwner = me?.id === q.employee.id;
  const quoteLocked = !!q.invoice || q.payments.length > 0 || q.status === "accepted" || !!q.signedAt;
  // Managers and permission-holders (e.g. accountant) can manage money even
  // after the contract locks; before lock the quote owner can too.
  const canManageMoney = initialCanManageMoney || (!quoteLocked && isOwner);

  // --- Reassign to another customer ---------------------------------------
  useEffect(() => {
    if (!showReassign || reassignMode !== "existing") return;
    const term = reassignSearch.trim();
    if (term.length < 2) { setReassignResults([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { customers: [] }))
        .then((d) => setReassignResults(d.customers || []))
        .catch(() => {});
    }, 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [reassignSearch, showReassign, reassignMode]);

  const doReassign = async (payload: object, label: string) => {
    setReassignBusy(true);
    try {
      const res = await fetch(`/api/quotations/${id}/reassign`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || t("qdReassignFail")); return; }
      setQ((prev) => prev ? { ...prev, customer: { ...prev.customer, name: data.name } } : prev);
      toast.success(`${t("qdReassignedTo")} ${label}`);
      setShowReassign(false);
      setReassignSearch(""); setReassignResults([]);
      setNewCust({ name: "", phone: "", governorate: "", wilayat: "" });
      router.refresh();
    } catch { toast.error(t("qdReassignError")); }
    finally { setReassignBusy(false); }
  };

  const ACTION_LABELS: Record<string, string> = {
    create: t("qdActCreate"), update: t("qdActUpdate"), reassign: t("qdActReassign"), renumber: t("qdActRenumber"),
    import: t("qdActImport"), import_undo: t("qdActImportUndo"), delete: t("qdActDelete"), restore: t("qdActRestore"),
    status: t("qdActStatus"), status_change: t("qdActStatus"), manager_override_edit: t("qdActManagerEdit"),
    payment: t("qdActPayment"),
  };
  const toggleActivity = () => {
    const next = !showActivity;
    setShowActivity(next);
    if (next && activity === null) {
      fetch(`/api/quotations/${id}/activity`)
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((d) => setActivity(d.items || []))
        .catch(() => setActivity([]));
    }
  };

  const groupedItems: Record<string, typeof q.items> = {};
  q.items.forEach((item) => {
    const cat = locale === "en" && item.category.nameEn ? item.category.nameEn : item.category.nameAr;
    if (!groupedItems[cat]) groupedItems[cat] = [];
    groupedItems[cat].push(item);
  });

  return (
    <>
      <div className="no-print">
        <div className="flex items-center gap-3 mb-6">
          <Link href="/quotations" className="text-gray-400 hover:text-gray-600">
            <ArrowRight className="w-5 h-5" />
          </Link>
          <div className="flex-1">
            <h1 className="text-2xl font-bold flex items-center gap-3 flex-wrap">
              <span className="font-mono-en">{q.quoteNumber}</span>
              {q.originalNumber && (
                <span className="text-xs font-bold font-mono-en px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300" title={t("qdOldRefTitle")}>
                  {t("qdRef")}: {q.originalNumber}
                </span>
              )}
              <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${status.color}`}>{statusLabel}</span>
            </h1>
            <p className="text-sm text-gray-400 mt-1">
              {t("createdBy")} {q.employee.name} - {new Date(q.createdAt).toLocaleDateString(dateLocale)}
            </p>
          </div>

          <div className="flex gap-2">
            <button onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50">
              <Printer className="w-4 h-4" />
              {t("print")}
            </button>
            {/* iOS PWAs can't save an inline PDF, so prepare the real file and
                open the native sheet (Save to Files / Print / share). */}
            <button onClick={() => handleSendPdf(false)} disabled={sendingPdf}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50 disabled:opacity-50">
              {sendingPdf ? <Clock className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              PDF
            </button>
            <div className="relative flex">
              <button onClick={() => setWaMenu((v) => !v)} disabled={whatsapping || sendingPdf}
                className="flex items-center gap-2 px-4 py-2 border border-green-200 text-green-600 rounded text-sm font-bold hover:bg-green-50 disabled:opacity-50 whitespace-nowrap">
                {whatsapping || sendingPdf ? <Clock className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
                {t("whatsapp")}
              </button>
              {waMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setWaMenu(false)} />
                  <div className="absolute z-40 mt-1 end-0 w-56 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg overflow-hidden">
                    <button onClick={() => { setWaMenu(false); handleWhatsApp(); }}
                      className="flex w-full items-center gap-2 px-4 py-3 text-sm font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 text-right">
                      <MessageCircle className="w-4 h-4 text-green-600 shrink-0" /> {t("waApprovalMsg")}
                    </button>
                    <button onClick={() => handleSendPdf(true)}
                      className="flex w-full items-center gap-2 px-4 py-3 text-sm font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 border-t border-gray-100 dark:border-gray-700 text-right">
                      <Download className="w-4 h-4 text-green-600 shrink-0" /> {t("waSendPdf")}
                    </button>
                  </div>
                </>
              )}
            </div>
            <button onClick={handleShare} disabled={sharing}
              className="flex items-center gap-2 px-4 py-2 border border-blue-200 text-blue-600 rounded text-sm font-bold hover:bg-blue-50 disabled:opacity-50">
              <Share2 className="w-4 h-4" />
              {t("shareWithCustomer")}
            </button>
            <button onClick={handleDuplicate} disabled={duplicating}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded text-sm font-bold hover:bg-gray-50 disabled:opacity-50">
              {duplicating ? <Clock className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
              {t("duplicate")}
            </button>
            {(q.status === "draft" || q.status === "pending" || q.status === "revised" || me?.role !== "sales") && (
              <Link href={`/quotations/${id}/edit`}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 border rounded text-sm font-bold hover:bg-gray-50",
                  (q.invoice || q.payments.length > 0 || q.status === "accepted") && me?.role !== "sales"
                    ? "border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-900/20"
                    : "border-gray-200"
                )}>
                <Pencil className="w-4 h-4" />
                {(q.invoice || q.payments.length > 0 || q.status === "accepted") && me?.role !== "sales" ? t("managerEditLocked") : t("edit")}
              </Link>
            )}
            {(q.status === "draft" || q.status === "pending" || q.status === "revised") && (
              <button onClick={() => updateStatus("approved")} disabled={statusBusy}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded text-sm font-bold hover:bg-green-700 disabled:opacity-50">
                {statusBusy ? <Clock className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                {t("approveQuoteBtn")}
              </button>
            )}
            {q.status === "approved" && (
              <button onClick={() => { setContractDate(q.deliveryDate ? new Date(q.deliveryDate).toISOString().split("T")[0] : ""); setContractTime(q.deliveryTime || ""); setShowContract(true); }}
                className="flex items-center gap-2 px-4 py-2 bg-gray-900 dark:bg-white dark:text-gray-900 text-white rounded text-sm font-bold hover:opacity-90">
                <FileText className="w-4 h-4" />
                {t("convertToContract")}
              </button>
            )}
            {(q.status === "approved" || q.status === "accepted") && !q.invoice && canManageMoney && (
              <button onClick={handleCreateInvoice} disabled={creatingInvoice}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded text-sm font-bold hover:bg-emerald-700 disabled:opacity-50">
                <Receipt className="w-4 h-4" />
                {creatingInvoice ? t("issuingInvoice") : t("issueInvoice")}
              </button>
            )}
            {q.invoice && (
              <a href={`/api/invoices/${q.invoice.id}/pdf`} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2 px-4 py-2 border border-emerald-200 text-emerald-600 rounded text-sm font-bold hover:bg-emerald-50">
                <Receipt className="w-4 h-4" />
                {t("invoice")} {q.invoice.invoiceNumber}
              </a>
            )}
            {canDeleteQuote && !q.invoice && (
              <button onClick={() => { setDeleteReason(""); setShowDeleteModal(true); }}
                className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded text-sm font-bold hover:bg-red-50">
                <Trash2 className="w-4 h-4" /> {t("qdDeleteBtn")}
              </button>
            )}
          </div>
        </div>

        {showDeleteModal && (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !deleting && setShowDeleteModal(false)}>
            <div className="bg-white dark:bg-gray-900 w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-lg font-bold flex items-center gap-2 text-red-600"><Trash2 className="w-5 h-5" /> {t("qdDeleteBtn")}</h3>
              {q.payments.length > 0 && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 px-3 py-2.5 text-sm font-semibold">
                  {t("qdPaymentsWarnA")}{q.payments.length}{t("qdPaymentsWarnB")}
                </div>
              )}
              <p className="text-sm text-gray-600 dark:text-gray-300">{t("qdDeleteConfirmLine")}</p>
              <div>
                <label className="block text-sm font-semibold text-gray-600 mb-1">{t("qdDeleteReasonLabel")} <span className="text-gray-400 font-normal">({t("qdOptionalLogged")})</span></label>
                <textarea value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} rows={2} className="field-textarea w-full" placeholder={t("qdDeleteReasonPh")} />
              </div>
              <div className="flex gap-2 pt-1">
                <button onClick={() => setShowDeleteModal(false)} disabled={deleting} className="flex-1 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 disabled:opacity-50">{t("cancel")}</button>
                <button onClick={handleDelete} disabled={deleting} className="flex-1 py-2.5 rounded-lg bg-red-600 text-white text-sm font-bold hover:bg-red-700 disabled:opacity-50 flex items-center justify-center gap-2">
                  {deleting ? <Clock className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} {t("qdConfirmDelete")}
                </button>
              </div>
            </div>
          </div>
        )}

        {shareUrl && (
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded p-4 mt-4 no-print">
            <p className="text-sm font-bold text-blue-800 dark:text-blue-200 mb-2 flex items-center gap-2">
              <Share2 className="w-4 h-4" /> {t("shareLinkTitle")}
            </p>
            <div className="flex gap-2">
              <input readOnly value={shareUrl} dir="ltr" className="field flex-1 min-w-0 text-xs" onFocus={(e) => e.target.select()} />
              <button onClick={() => { navigator.clipboard?.writeText(shareUrl); toast.success(t("copied")); }}
                className="flex items-center gap-1.5 px-4 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 shrink-0">
                <Copy className="w-4 h-4" /> {t("copy")}
              </button>
            </div>
            <p className="text-xs text-blue-700 dark:text-blue-300 mt-2">{t("shareLinkHint")}</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4" /> {t("customerInfo")}
              </h2>
              {isManager && (
                <button onClick={() => setShowReassign(true)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline print:hidden"
                  title={t("qdReassignBtnTitle")}>
                  <RotateCcw className="w-3.5 h-3.5" /> {t("qdReassignBtn")}
                </button>
              )}
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-lg font-bold">{displayName(q.customer.name, locale)}</p>
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Phone className="w-4 h-4" />
                <span className="font-mono-en">{q.customer.phoneCode} {q.customer.phone}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <MapPin className="w-4 h-4" />
                <span>{govLabel(q.customer.governorate, locale)} - {wilayatLabel(q.customer.wilayat, locale)}</span>
              </div>
            </div>
            <div className="border-t border-gray-100 mt-4 pt-4 space-y-3">
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <CalendarDays className="w-4 h-4" />
                <span>{t("validUntil")}: {q.validUntil ? new Date(q.validUntil).toLocaleDateString(dateLocale) : "—"}</span>
              </div>
              {q.deliveryDate && (
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <Clock className="w-4 h-4" />
                  <span>{t("deliveryDate")}: {new Date(q.deliveryDate).toLocaleDateString(dateLocale)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-5">
            <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <FileText className="w-4 h-4" /> {t("itemDetails")} ({q.items.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="text-right py-2 text-xs text-gray-400 font-semibold">#</th>
                    <th className="text-right py-2 text-xs text-gray-400 font-semibold">{t("item")}</th>
                    <th className="text-right py-2 text-xs text-gray-400 font-semibold">{t("quantity")}</th>
                    <th className="text-right py-2 text-xs text-gray-400 font-semibold">{t("price")}</th>
                    <th className="text-right py-2 text-xs text-gray-400 font-semibold">{t("extras")}</th>
                    <th className="text-right py-2 text-xs text-gray-400 font-semibold">{t("total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(groupedItems).map(([catName, catItems]) => (
                    <>
                      <tr key={catName}>
                        <td colSpan={6} className="py-2 bg-gray-50 px-3 font-bold text-xs text-gray-500 uppercase">
                          {catName}
                        </td>
                      </tr>
                      {catItems.map((item, i) => (
                        <tr key={item.id} className="border-b border-gray-50">
                          <td className="py-2.5 font-mono-en text-gray-400">{i + 1}</td>
                          <td className="py-2.5 font-semibold">{item.description}</td>
                          <td className="py-2.5 font-mono-en">{item.quantity}</td>
                          <td className="py-2.5 font-mono-en">{fmtCur(item.unitPrice)}</td>
                          <td className="py-2.5 font-mono-en">{item.extras > 0 ? fmtCur(item.extras) : "-"}</td>
                          <td className="py-2.5 font-mono-en font-bold">{fmtCur(item.lineTotal)}</td>
                        </tr>
                      ))}
                    </>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border-t border-gray-200 mt-4 pt-4 space-y-2 max-w-xs mr-auto">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">{t("subtotal")}</span>
                <span className="font-bold font-mono-en">{fmtCur(q.subtotal)}</span>
              </div>
              {q.additionalFee > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">{t("addFeeRow")}</span>
                  <span className="font-bold font-mono-en text-gray-400">{fmtCur(q.additionalFee)}</span>
                </div>
              )}
              {q.discountAmount > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">{t("discountRow")}</span>
                  <span className="font-bold font-mono-en text-[#a4442f]">− {fmtCur(q.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">{t("vat")} ({(q.vatRate * 100).toFixed(0)}%)</span>
                <span className="font-bold font-mono-en">{fmtCur(q.vatAmount)}</span>
              </div>
              <div className="flex justify-between text-lg pt-2 border-t border-gray-200">
                <span className="font-bold">{t("grandTotal")}</span>
                <span className="font-black font-mono-en">{fmtCur(q.total)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">{t("advancePayment")}{q.advanceIsFixed ? "" : ` (${Math.round(q.advancePct)}%)`}</span>
                <span className="font-bold font-mono-en text-green-600">{fmtCur(q.advanceAmount)}</span>
              </div>
            </div>

            {/* Internal wood-sheet estimate — managers only, never shown to the
                customer (absent from the PDF, share link and print). */}
            {initialCanManageMoney && initialSheets > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-3 py-2.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  <Lock className="w-3.5 h-3.5" /> {t("sheetsInternalOnly")}
                </span>
                <span className="inline-flex items-center gap-1.5 text-sm font-black text-amber-800 dark:text-amber-200">
                  <SquareStack className="w-4 h-4" /> {t("sheetsNeeded")}: <span className="font-mono-en">{initialSheets}</span>
                </span>
              </div>
            )}
          </div>
        </div>

        {q.statusComment && (q.status === "declined" || q.status === "revised" || q.status === "approved") && (
          <div className={cn(
            "border rounded p-4 mt-6 flex items-start gap-3",
            q.status === "declined" ? "bg-red-50 border-red-200" :
            q.status === "revised" ? "bg-orange-50 border-orange-200" :
            "bg-green-50 border-green-200"
          )}>
            <MessageSquare className={cn("w-5 h-5 mt-0.5 flex-shrink-0",
              q.status === "declined" ? "text-red-500" :
              q.status === "revised" ? "text-orange-500" : "text-green-500"
            )} />
            <div>
              <p className={cn("text-sm font-bold",
                q.status === "declined" ? "text-red-700" :
                q.status === "revised" ? "text-orange-700" : "text-green-700"
              )}>
                {q.status === "declined" ? t("declineReason") : q.status === "revised" ? t("revisionNote") : t("approvalNote")}
              </p>
              <p className="text-sm text-gray-700 mt-1">{q.statusComment}</p>
            </div>
          </div>
        )}

        {q.managerEditedAt && (
          <div className="border rounded p-4 mt-6 flex items-start gap-3 bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800">
            <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0 text-amber-500" />
            <div>
              <p className="text-sm font-bold text-amber-700 dark:text-amber-300">{t("managerEditedBadge")}</p>
              {q.managerEditNote && <p className="text-sm text-gray-700 dark:text-gray-300 mt-1">{q.managerEditNote}</p>}
            </div>
          </div>
        )}

        {q.notes && (
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-5 mt-6">
            <h2 className="text-sm font-bold text-gray-400 mb-2">{t("notes")}</h2>
            <p className="text-sm text-gray-700">{q.notes}</p>
          </div>
        )}

        {terms && (
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-5 mt-6">
            <h2 className="text-sm font-bold text-gray-400 mb-3">{t("termsAndConditions")}</h2>
            <ul className="space-y-1.5">
              {terms.split("\n").filter(Boolean).map((line, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-gray-600">
                  <span className="text-gray-300 mt-0.5">•</span>
                  {line}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Contract signature: show the signed record, or let the rep capture
            it in person on this device. */}
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-5 mt-6 no-print">
          <h2 className="text-sm font-bold text-gray-400 mb-3 flex items-center gap-2">
            <Pencil className="w-4 h-4" /> {t("contractSignature")}
          </h2>
          {q.signedAt ? (
            <>
              <div className="flex flex-wrap items-end gap-6">
                <div>
                  <p className="text-xs text-gray-400 mb-1">{t("signerName")}</p>
                  <p className="font-bold text-gray-800 dark:text-gray-100">{q.signerName}</p>
                  <p className="text-xs text-gray-400 mt-2 font-mono-en">
                    {new Date(q.signedAt).toLocaleString(locale === "ar" ? "ar-OM" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                </div>
                {q.signatureData && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={q.signatureData} alt="signature" className="h-20 bg-white border border-gray-200 rounded px-2" />
                )}
              </div>
              <DeliveryDateEditor
                id={id}
                deliveryDate={q.deliveryDate}
                deliveryTime={q.deliveryTime}
                onSaved={(u) => setQ((prev) => prev ? { ...prev, ...u } : prev)}
              />
            </>
          ) : (
            <SignCapture id={id} onSigned={(u) => setQ((prev) => prev ? { ...prev, ...u } : prev)} />
          )}
        </div>

        {(q.status === "approved" || q.status === "accepted") && (() => {
          const totalPaid = q.payments.reduce((s, p) => s + p.amount, 0);
          const remaining = q.total - totalPaid;
          const paidPct = q.total > 0 ? (totalPaid / q.total) * 100 : 0;
          const canRecordPayment = canManageMoney;
          return (
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded mt-6">
              <div className="p-5 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider flex items-center gap-2">
                  <Banknote className="w-4 h-4" /> {t("payments")}
                </h2>
                {canRecordPayment && (
                  <button onClick={() => setShowPayForm(!showPayForm)}
                    className="flex items-center gap-1 text-sm font-bold text-gray-900 hover:text-gray-600 transition-colors">
                    <Plus className="w-4 h-4" /> {t("recordPayment")}
                  </button>
                )}
              </div>

              <div className="p-5">
                <div className="flex items-center gap-4 mb-4">
                  <div className="flex-1">
                    <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-green-500 rounded-full transition-all" style={{ width: `${Math.min(paidPct, 100)}%` }} />
                    </div>
                  </div>
                  <span className="text-sm font-bold font-mono-en text-green-600">{paidPct.toFixed(0)}%</span>
                </div>
                <div className="grid grid-cols-3 gap-4 text-center mb-4">
                  <div>
                    <p className="text-xs text-gray-400">{t("grandTotal")}</p>
                    <p className="font-bold font-mono-en">{fmtCur(q.total)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">{t("paid")}</p>
                    <p className="font-bold font-mono-en text-green-600">{fmtCur(totalPaid)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">{t("remaining")}</p>
                    <p className="font-bold font-mono-en text-red-600">{fmtCur(remaining)}</p>
                  </div>
                </div>

                {showPayForm && remaining > 0 && (
                  <div className="border border-gray-200 rounded p-4 mb-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 mb-1">{t("amount")} *</label>
                        <input type="text" inputMode="decimal" dir="ltr"
                          value={payAmount}
                          onChange={(e) => setPayAmount(normalizeNumeric(e.target.value))}
                          className="field font-mono-en"
                          placeholder={`${t("maxAmount")} ${remaining.toFixed(3)}`} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 mb-1">{t("paymentMethod")}</label>
                        <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}
                          className="field">
                          {Object.entries(PAYMENT_METHOD_KEYS).map(([k, lk]) => <option key={k} value={k}>{t(lk)}</option>)}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1">{t("reference")}</label>
                      <input type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)}
                        className="field font-mono-en" placeholder={t("optional")} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1">{t("notes")}</label>
                      <textarea value={payNotes} onChange={(e) => setPayNotes(e.target.value)} rows={2}
                        className="field-textarea resize-y" placeholder={t("optional")} />
                    </div>
                    <button onClick={handleAddPayment} disabled={paying || !payAmount || Number(payAmount) <= 0}
                      className="w-full flex items-center justify-center gap-2 bg-green-600 text-white px-4 py-2.5 rounded text-sm font-bold hover:bg-green-700 disabled:opacity-50 transition-colors">
                      <CreditCard className="w-4 h-4" />
                      {paying ? t("recording") : t("recordPaymentBtn")}
                    </button>
                  </div>
                )}

                {q.payments.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-200">
                          <th className="text-right py-2 text-xs text-gray-400">{t("amount")}</th>
                          <th className="text-right py-2 text-xs text-gray-400">{t("method")}</th>
                          <th className="text-right py-2 text-xs text-gray-400">{t("reference")}</th>
                          <th className="text-right py-2 text-xs text-gray-400">{t("by")}</th>
                          <th className="text-right py-2 text-xs text-gray-400">{t("date")}</th>
                          <th className="text-right py-2 text-xs text-gray-400"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {q.payments.map((p) => (
                          <tr key={p.id} className="border-b border-gray-50">
                            <td className="py-2 font-mono-en font-bold text-green-600">{fmtCur(p.amount)}</td>
                            <td className="py-2 text-gray-500">{PAYMENT_METHOD_KEYS[p.method] ? t(PAYMENT_METHOD_KEYS[p.method]) : p.method}</td>
                            <td className="py-2 font-mono-en text-gray-400 text-xs">{p.reference || "—"}</td>
                            <td className="py-2 text-gray-500 text-xs">{p.recorder.name}</td>
                            <td className="py-2 font-mono-en text-gray-400 text-xs">{new Date(p.paidAt).toLocaleDateString(dateLocale)}</td>
                            <td className="py-2">
                              <div className="flex items-center gap-3">
                                <a href={`/api/payments/${p.id}/pdf`} target="_blank" rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-gray-900" title={t("receiptLabel")}>
                                  <Receipt className="w-3.5 h-3.5" />
                                  {t("receiptLabel")}
                                </a>
                                {canManageMoney && (
                                  <button type="button" onClick={() => handleDeletePayment(p.id)} disabled={deletingPayId === p.id}
                                    className="inline-flex items-center gap-1 text-xs font-bold text-red-500 hover:text-red-700 disabled:opacity-40"
                                    title={t("qdDeletePayment")}>
                                    <Trash2 className="w-3.5 h-3.5" />
                                    {t("qdDeletePayment")}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-gray-400 text-center py-4">{t("noPayments")}</p>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Activity log */}
      <div className="mt-6 print:hidden">
        <button onClick={toggleActivity}
          className="inline-flex items-center gap-2 text-sm font-bold text-gray-500 hover:text-gray-900 dark:hover:text-white">
          <Clock className="w-4 h-4" /> {t("qdActivityLog")} {showActivity ? "▲" : "▼"}
        </button>
        {showActivity && (
          <div className="mt-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-4">
            {activity === null ? (
              <p className="text-sm text-gray-400 flex items-center gap-2"><Clock className="w-4 h-4 animate-spin" /> {t("loadingDots")}</p>
            ) : activity.length === 0 ? (
              <p className="text-sm text-gray-400">{t("qdNoActivity")}</p>
            ) : (
              <ul className="space-y-2.5">
                {activity.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 text-sm">
                    <span className="mt-1.5 w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold">{ACTION_LABELS[a.action] || a.action}
                        <span className="font-normal text-gray-400"> — {a.by}</span>
                      </p>
                      {a.details && <p className="text-xs text-gray-500 break-words">{a.details}</p>}
                      <p className="text-xs text-gray-400 font-mono-en">{new Date(a.at).toLocaleString(dateLocale)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Convert-to-contract modal */}
      {showContract && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 print:hidden" onClick={() => setShowContract(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold mb-1 flex items-center gap-2"><CalendarDays className="w-4 h-4" /> {t("convertContractTitle")}</h3>
            <p className="text-xs text-gray-500 mb-4">{q.deliveryDate ? t("contractDatePreattached") : t("contractDateNew")}</p>
            <div className="grid grid-cols-3 gap-2 mb-2">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-gray-500 mb-1">{t("deliveryDate")}</label>
                <input type="date" value={contractDate} onChange={(e) => setContractDate(e.target.value)} className="field font-mono-en w-full" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{t("deliveryTimeLabel")}</label>
                <input type="time" value={contractTime} onChange={(e) => setContractTime(e.target.value)} className="field font-mono-en w-full" />
              </div>
            </div>
            {contractDate && dayCount !== null && (
              <p className={cn("text-xs font-semibold mb-4 flex items-center gap-1.5", dayCount === 0 ? "text-emerald-600" : "text-amber-600 dark:text-amber-400")}>
                {dayCount === 0
                  ? t("sameDayFree")
                  : <><CalendarDays className="w-3.5 h-3.5" /> <span className="font-mono-en">{dayCount}</span> {t("sameDayDeliveries")}</>}
              </p>
            )}
            {!(contractDate && dayCount !== null) && <div className="mb-4" />}
            <div className="flex gap-2">
              <button onClick={() => convertToContract()} disabled={contractBusy || !contractDate}
                className="flex-1 inline-flex items-center justify-center gap-2 h-10 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
                {contractBusy ? <Clock className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} {t("convertContractCta")}
              </button>
              <button onClick={() => setShowContract(false)} className="px-4 h-10 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-300">{t("qdClose")}</button>
            </div>
          </div>
        </div>
      )}

      {/* Concurrent-order (merge vs. separate) choice modal */}
      {dupSibling && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4 print:hidden" onClick={() => setDupSibling(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold mb-1 flex items-center gap-2">
              <Users className="w-5 h-5 text-amber-500" /> {t("dupTitle")}
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">{t("dupBody")}</p>
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/60 dark:bg-amber-900/10 p-3 mb-4 text-sm">
              <p className="font-bold">{dupSibling.customer?.name || "—"}</p>
              <p className="text-gray-500 dark:text-gray-400">
                {t("dupExistingOrder")}: <span className="font-mono-en">{dupSibling.quoteNumber}</span>
                {dupSibling.boardMonth ? ` — ${new Date(dupSibling.boardMonth).toLocaleDateString(dateLocale, { year: "numeric", month: "long" })}` : ""}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button onClick={() => convertToContract("merge", dupSibling.id)} disabled={contractBusy}
                className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-lg bg-teal-600 text-white text-sm font-bold disabled:opacity-50">
                <Users className="w-4 h-4" /> {t("dupMerge")}
              </button>
              <button onClick={() => convertToContract("separate")} disabled={contractBusy}
                className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-lg border border-gray-300 dark:border-gray-600 text-sm font-bold text-gray-700 dark:text-gray-200 disabled:opacity-50">
                {t("dupSeparate")}
              </button>
              <button onClick={() => setDupSibling(null)} className="w-full h-9 text-xs font-bold text-gray-400">{t("qdClose")}</button>
            </div>
          </div>
        </div>
      )}

      {/* Reassign-to-another-customer modal */}
      {showReassign && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 print:hidden" onClick={() => setShowReassign(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-xl p-5 w-full max-w-md max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold mb-1 flex items-center gap-2"><RotateCcw className="w-4 h-4" /> {t("qdReassignTitle")}</h3>
            <p className="text-xs text-gray-400 mb-3">{t("qdReassignDescA")} <b>{displayName(q.customer.name, locale)}</b>{t("qdReassignDescB")}</p>
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden mb-3 text-sm">
              <button onClick={() => setReassignMode("existing")}
                className={cn("px-3 py-1.5 font-semibold", reassignMode === "existing" ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900" : "text-gray-500")}>{t("qdExistingCustomer")}</button>
              <button onClick={() => setReassignMode("new")}
                className={cn("px-3 py-1.5 font-semibold border-r border-gray-200 dark:border-gray-700", reassignMode === "new" ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900" : "text-gray-500")}>{t("qdNewCustomer")}</button>
            </div>

            {reassignMode === "existing" ? (
              <div>
                <input value={reassignSearch} onChange={(e) => setReassignSearch(e.target.value)} autoFocus
                  className="field mb-2" placeholder={t("qdReassignSearchPh")} />
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {reassignResults.length === 0 && reassignSearch.trim().length >= 2 && (
                    <p className="text-xs text-gray-400 py-2">{t("qdNoResultsTryNew")}</p>
                  )}
                  {reassignResults.map((c) => (
                    <button key={c.id} disabled={reassignBusy} onClick={() => doReassign({ customerId: c.id }, c.name)}
                      className="w-full text-right p-2.5 rounded-lg border border-gray-100 dark:border-gray-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 disabled:opacity-50">
                      <p className="text-sm font-bold">{displayName(c.name, locale)}</p>
                      <p className="text-xs text-gray-400 font-mono-en">{c.phone} · {govLabel(c.governorate, locale)}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <input value={newCust.name} onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
                  className="field" placeholder={t("qdCustNamePh")} autoFocus />
                <input value={newCust.phone} onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
                  className="field font-mono-en" placeholder={t("qdPhonePh")} />
                <div className="grid grid-cols-2 gap-2">
                  <input value={newCust.governorate} onChange={(e) => setNewCust({ ...newCust, governorate: e.target.value })}
                    className="field" placeholder={t("qdGovPh")} />
                  <input value={newCust.wilayat} onChange={(e) => setNewCust({ ...newCust, wilayat: e.target.value })}
                    className="field" placeholder={t("qdWilayatPh")} />
                </div>
                <button disabled={reassignBusy || !newCust.name.trim()}
                  onClick={() => doReassign({ newCustomer: newCust }, newCust.name.trim())}
                  className="w-full h-10 rounded-lg bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-sm font-bold disabled:opacity-50">
                  {t("qdCreateAndReassign")}
                </button>
              </div>
            )}
            <button onClick={() => setShowReassign(false)} className="mt-3 text-xs font-semibold text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">{t("qdClose")}</button>
          </div>
        </div>
      )}

      {/* PDF ready — share on a fresh tap (iOS opens the share sheet only from
          a direct gesture). */}
      {pdfShare && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-4 bg-black/50 print:hidden" onClick={() => setPdfShare(null)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 w-full max-w-sm shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-3">
              <Download className="w-6 h-6 text-green-600" />
            </div>
            <p className="font-bold text-lg">{t("pdfReadyTitle")}</p>
            <p className="text-sm text-gray-500 mt-1 mb-5">{t("pdfReadySub")}</p>
            <button onClick={doSharePdf}
              className="w-full h-12 rounded-xl bg-gray-900 dark:bg-white dark:text-gray-900 hover:bg-gray-800 text-white font-bold flex items-center justify-center gap-2">
              <Share2 className="w-5 h-5" /> {t("pdfShareNow")}
            </button>
            <button onClick={() => setPdfShare(null)}
              className="w-full h-10 mt-2 text-gray-500 font-bold text-sm">{t("cancel")}</button>
          </div>
        </div>
      )}

      {/* Print View */}
      <div className="hidden print:block p-8" dir="rtl">
        <div className="text-center mb-8 border-b-2 border-gray-900 pb-6">
          <h1 className="text-3xl font-black">HOMEX</h1>
          <p className="text-sm text-gray-500 mt-1">{t("quotePrint")}</p>
          <p className="text-xs text-gray-400 mt-2 font-mono-en">{q.quoteNumber}</p>
        </div>

        <div className="grid grid-cols-2 gap-8 mb-8 text-sm">
          <div>
            <h3 className="font-bold text-gray-500 text-xs uppercase mb-2">{t("customerInfo")}</h3>
            <p className="font-bold text-lg">{displayName(q.customer.name, locale)}</p>
            <p className="text-gray-600">{q.customer.phoneCode} {q.customer.phone}</p>
            <p className="text-gray-600">{govLabel(q.customer.governorate, locale)} - {wilayatLabel(q.customer.wilayat, locale)}</p>
          </div>
          <div className="text-left">
            <h3 className="font-bold text-gray-500 text-xs uppercase mb-2">{t("quoteDetails")}</h3>
            <p>{t("date")}: {new Date(q.createdAt).toLocaleDateString(dateLocale)}</p>
            <p>{t("validUntil")}: {q.validUntil ? new Date(q.validUntil).toLocaleDateString(dateLocale) : "-"}</p>
            {q.deliveryDate && <p>{t("deliveryDate")}: {new Date(q.deliveryDate).toLocaleDateString(dateLocale)}</p>}
            <p>{t("employee")}: {q.employee.name}</p>
          </div>
        </div>

        <table className="w-full text-sm border-collapse mb-6">
          <thead>
            <tr className="bg-gray-900 text-white">
              <th className="text-right p-2 border">#</th>
              <th className="text-right p-2 border">{t("item")}</th>
              <th className="text-right p-2 border">{t("quantity")}</th>
              <th className="text-right p-2 border">{t("unitPrice")}</th>
              <th className="text-right p-2 border">{t("total")}</th>
            </tr>
          </thead>
          <tbody>
            {q.items.map((item, i) => (
              <tr key={item.id} className="border">
                <td className="p-2 border">{i + 1}</td>
                <td className="p-2 border font-semibold">{item.description}</td>
                <td className="p-2 border text-center">{item.quantity}</td>
                <td className="p-2 border font-mono-en">{fmtCur(item.unitPrice)}</td>
                <td className="p-2 border font-mono-en font-bold">{fmtCur(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end">
          <div className="w-64 space-y-1 text-sm">
            <div className="flex justify-between"><span>{t("subtotal")}</span><span className="font-bold font-mono-en">{fmtCur(q.subtotal)}</span></div>
            {q.additionalFee > 0 && <div className="flex justify-between"><span>{t("addFeeRow")}</span><span className="font-mono-en text-gray-400">{fmtCur(q.additionalFee)}</span></div>}
            {q.discountAmount > 0 && <div className="flex justify-between"><span>{t("discountRow")}</span><span className="font-mono-en text-[#a4442f]">− {fmtCur(q.discountAmount)}</span></div>}
            <div className="flex justify-between"><span>{t("tax")} ({(q.vatRate * 100).toFixed(0)}%)</span><span className="font-mono-en">{fmtCur(q.vatAmount)}</span></div>
            <div className="flex justify-between border-t-2 border-gray-900 pt-2 text-lg">
              <span className="font-bold">{t("grandTotal")}</span>
              <span className="font-black font-mono-en">{fmtCur(q.total)}</span>
            </div>
            <div className="flex justify-between text-green-700">
              <span>{t("advancePayment")}{q.advanceIsFixed ? "" : ` (${Math.round(q.advancePct)}%)`}</span>
              <span className="font-bold font-mono-en">{fmtCur(q.advanceAmount)}</span>
            </div>
          </div>
        </div>

        {terms && (
          <div className="mt-8 pt-4 border-t">
            <h3 className="font-bold text-sm mb-2">{t("termsAndConditions")}:</h3>
            <ul className="space-y-1 text-xs text-gray-600">
              {terms.split("\n").filter(Boolean).map((line, i) => (
                <li key={i}>• {line}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-12 pt-4 border-t text-center text-xs text-gray-400">
          <p>Homex - Quotation Management System</p>
        </div>
      </div>

    </>
  );
}

// Set / adjust the delivery date on an accepted order. Saving a date pushes the
// order into the work board (needs_preparation) so it never gets stuck after
// signing. Shown under the signature record.
function DeliveryDateEditor({
  id,
  deliveryDate,
  deliveryTime,
  onSaved,
}: {
  id: string;
  deliveryDate: string | null;
  deliveryTime: string | null;
  onSaved: (u: { deliveryDate: string | null; deliveryTime: string | null; workStatus?: string }) => void;
}) {
  const { t, dateLocale } = useI18n();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(deliveryDate ? new Date(deliveryDate).toISOString().split("T")[0] : "");
  const [time, setTime] = useState(deliveryTime || "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!date || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/quotations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliveryDate: date, deliveryTime: time || null }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); toast.error(d.error || t("errorOccurred")); return; }
      onSaved({ deliveryDate: new Date(date).toISOString(), deliveryTime: time || null, workStatus: "needs_preparation" });
      setEditing(false);
      toast.success(t("deliveryDateSavedToWork"));
    } catch {
      toast.error(t("errorOccurred"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-700">
      {!editing ? (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-sm">
            <CalendarDays className="w-4 h-4 text-gray-400" />
            {deliveryDate ? (
              <span className="font-bold text-gray-800 dark:text-gray-100">
                {t("deliveryDateLabel")}: <span className="font-mono-en">{new Date(deliveryDate).toLocaleDateString(dateLocale)}</span>
                {deliveryTime ? <span className="font-mono-en text-gray-500"> — {deliveryTime}</span> : null}
              </span>
            ) : (
              <span className="text-gray-500">{t("noDeliveryDateYet")}</span>
            )}
          </div>
          <button onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs font-bold">
            <CalendarDays className="w-3.5 h-3.5" /> {deliveryDate ? t("edit") : t("setDeliveryDate")}
          </button>
        </div>
      ) : (
        <div>
          <label className="block text-sm font-semibold text-gray-600 dark:text-gray-300 mb-1">{t("deliveryDateLabel")}</label>
          <div className="flex gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="field flex-1" />
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="field w-32" disabled={!date} />
          </div>
          <p className="text-xs text-gray-400 mt-1.5">{t("deliverySignHint")}</p>
          <div className="flex gap-2 mt-3">
            <button onClick={save} disabled={!date || busy}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-lg text-sm">
              {busy ? <Clock className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} {t("save")}
            </button>
            <button onClick={() => { setEditing(false); setDate(deliveryDate ? new Date(deliveryDate).toISOString().split("T")[0] : ""); setTime(deliveryTime || ""); }}
              className="px-4 py-2 rounded-lg text-sm font-bold border border-gray-300 text-gray-600">
              {t("cancel")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// In-person signing widget on the detail page: the customer signs on the rep's
// device. Posts to the internal sign endpoint and reports the stored fields
// back so the parent updates without a reload.
function SignCapture({
  id,
  onSigned,
}: {
  id: string;
  onSigned: (u: { signatureData: string; signerName: string; signedAt: string; status: string; deliveryDate?: string | null; deliveryTime?: string | null }) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliveryTime, setDeliveryTime] = useState("");

  const submit = () => {
    if (!name.trim()) return toast.error(t("nameRequired"));
    if (!sig) return toast.error(t("signatureRequired"));
    // Optimistic: show the signed record instantly and save in the background.
    // On failure, reload to fall back to the true (unsigned) server state.
    onSigned({
      signatureData: sig, signerName: name.trim(), signedAt: new Date().toISOString(), status: "accepted",
      deliveryDate: deliveryDate ? new Date(deliveryDate).toISOString() : null,
      deliveryTime: deliveryDate ? (deliveryTime || null) : null,
    });
    setOpen(false);
    fetch(`/api/quotations/${id}/sign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ signerName: name.trim(), signatureData: sig, deliveryDate: deliveryDate || null, deliveryTime: deliveryTime || null }),
    })
      .then(async (res) => {
        if (res.ok) { toast.success(t("signedSuccess")); return; }
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || t("errorOccurred"));
        setTimeout(() => window.location.reload(), 1200);
      })
      .catch(() => {
        toast.error(t("errorOccurred"));
        setTimeout(() => window.location.reload(), 1200);
      });
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="flex items-center gap-2 bg-gray-900 dark:bg-white text-white dark:text-gray-900 font-bold px-4 py-2.5 rounded-lg text-sm">
        <Pencil className="w-4 h-4" /> {t("signInPerson")}
      </button>
    );
  }

  return (
    <div className="max-w-md">
      <label className="block text-sm font-semibold text-gray-600 dark:text-gray-300 mb-1">{t("signerName")}</label>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("signerName")}
        className="field mb-3" />
      <label className="block text-sm font-semibold text-gray-600 dark:text-gray-300 mb-1">{t("signature")}</label>
      <SignaturePad onChange={setSig} clearLabel={t("clear")} />
      <div className="mt-3 rounded-lg border border-gray-200 dark:border-gray-700 p-3 bg-gray-50 dark:bg-gray-900/30">
        <label className="block text-sm font-semibold text-gray-600 dark:text-gray-300 mb-1">{t("deliveryDateOptionalSign")}</label>
        <div className="flex gap-2">
          <input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className="field flex-1" />
          <input type="time" value={deliveryTime} onChange={(e) => setDeliveryTime(e.target.value)} className="field w-32" disabled={!deliveryDate} />
        </div>
        <p className="text-xs text-gray-400 mt-1.5">{t("deliverySignHint")}</p>
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={submit}
          className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-lg text-sm">
          <CheckCircle className="w-4 h-4" /> {t("confirmSignature")}
        </button>
        <button onClick={() => setOpen(false)}
          className="px-4 py-2.5 rounded-lg text-sm font-bold border border-gray-300 text-gray-600">
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
