"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { SidebarUpdate } from "@/components/sidebar-update";
import { BarcodeScanner } from "@/components/barcode-scanner";
import {
  LayoutDashboard,
  CalendarCheck,
  FileText,
  FilePlus,
  Users,
  UsersRound,
  Inbox,
  Settings,
  ScrollText,
  BarChart3,
  Wallet,
  ShoppingBag,
  Warehouse,
  Layers,
  LogOut,
  Menu,
  X,
  Truck,
  CalendarClock,
  LifeBuoy,
  Ruler,
  SquareStack,
  Camera,
  AlertTriangle,
  Trash2,
  FileSpreadsheet,
  HardHat,
  Blinds,
  Tag,
  Palette,
  ShieldCheck,
} from "lucide-react";
import { useState, useEffect } from "react";
import { DarkModeToggle } from "@/components/dark-mode-toggle";
import { LanguageToggle } from "@/components/language-toggle";
import { useSidebar } from "@/components/sidebar-context";

const ROLE_KEYS: Record<string, TranslationKey> = {
  ceo: "roleCeo",
  admin: "roleAdmin",
  manager: "roleManager",
  sales: "roleSales",
  accountant: "roleAccountant",
  driver: "roleDriver",
  photographer: "rolePhotographer",
};

interface SidebarProps {
  user: { name: string; role: string; civilId: string };
  canAccessSettings?: boolean;
  canManagePricing?: boolean;
  canManageCatalog?: boolean;
  canAccessForeman?: boolean;
  canAccessStore?: boolean;
  canManageEmployees?: boolean;
  // Company-wide menu customization from Settings (hidden hrefs + custom order).
  menuHidden?: string[];
  menuOrder?: string[];
  // Permission keys the current user's role grants. Menu items with a `perm`
  // are shown only when that permission is present (dashboard has none — always
  // visible). Falls back to showing everything if not provided.
  permissions?: string[];
}

// `perm: undefined` → always visible. Otherwise the item shows when the user's
// role grants ANY of the listed permissions (so a read-only viewer role sees
// the same page a full-access role does).
const allItems: Array<{ href: string; labelKey: TranslationKey; icon: any; perm?: string[] }> = [
  { href: "/", labelKey: "dashboard", icon: LayoutDashboard },
  { href: "/quotations", labelKey: "quotations", icon: FileText, perm: ["quotes"] },
  { href: "/quotations/new", labelKey: "newQuotation", icon: FilePlus, perm: ["quotes_create"] },
  { href: "/customers", labelKey: "customers", icon: Users, perm: ["customers", "customers_view"] },
  { href: "/leads", labelKey: "leads", icon: Inbox, perm: ["customers", "quotes"] },
  { href: "/work-orders", labelKey: "workOrders", icon: Truck, perm: ["work_orders"] },
  { href: "/delivery-schedule", labelKey: "deliverySchedule", icon: CalendarClock, perm: ["deliveries", "deliveries_view"] },
  { href: "/delivery-board", labelKey: "dbTitle", icon: CalendarCheck },
  { href: "/curtain-orders", labelKey: "coTitle", icon: Blinds },
  { href: "/estimated-dates", labelKey: "estimatedDatesNav", icon: CalendarClock, perm: ["work_orders"] },
  { href: "/service-requests", labelKey: "serviceRequests", icon: LifeBuoy, perm: ["deliveries"] },
  { href: "/measurements", labelKey: "measurementsTitle", icon: Ruler, perm: ["deliveries"] },
  { href: "/photography", labelKey: "photography", icon: Camera, perm: ["photography"] },
  { href: "/reports", labelKey: "reports", icon: BarChart3, perm: ["reports"] },
  { href: "/expenses", labelKey: "expenses", icon: Wallet, perm: ["financials"] },
  { href: "/purchasing", labelKey: "purchasing", icon: ShoppingBag, perm: ["purchasing"] },
  { href: "/store", labelKey: "storeNav", icon: Warehouse },
  { href: "/employees", labelKey: "employees", icon: UsersRound, perm: ["employees"] },
  { href: "/workers", labelKey: "workers", icon: HardHat, perm: ["workers"] },
  { href: "/categories", labelKey: "categories", icon: Layers, perm: ["categories"] },
  { href: "/audit-logs", labelKey: "auditLogs", icon: ScrollText, perm: ["audit"] },
  { href: "/error-logs", labelKey: "errorLogs", icon: AlertTriangle, perm: ["audit"] },
  { href: "/import", labelKey: "importExcel", icon: FileSpreadsheet, perm: ["settings"] },
  { href: "/pricing", labelKey: "pricingTitle", icon: Tag, perm: undefined },
  { href: "/sheets", labelKey: "sheetsTitle", icon: SquareStack, perm: undefined },
  { href: "/catalog", labelKey: "catalogTitle", icon: Palette, perm: undefined },
  { href: "/foreman", labelKey: "foremanTitle", icon: HardHat, perm: undefined },
  { href: "/settings", labelKey: "settings", icon: Settings, perm: ["settings"] },
  { href: "/trash", labelKey: "trash", icon: Trash2, perm: ["trash"] },
  // Owner-only; further filtered below to civil id 2016 and the page 404s otherwise.
  { href: "/owner-audit", labelKey: "ownerAudit", icon: ShieldCheck },
];

// Items that can never be hidden/reordered away (always reachable) — the
// dashboard and Settings itself (so the customization can always be undone).
export const MENU_PROTECTED = new Set(["/", "/settings"]);

// Lightweight list for the Settings "customize menu" UI (no icon components).
export const NAV_ITEMS: { href: string; labelKey: TranslationKey }[] = allItems.map((i) => ({ href: i.href, labelKey: i.labelKey }));

export function Sidebar({ user, permissions, canAccessSettings, canManagePricing, canManageCatalog, canAccessForeman, canAccessStore, canManageEmployees, menuHidden, menuOrder }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { collapsed, mobileOpen, setMobileOpen } = useSidebar();
  const [logo, setLogo] = useState("");
  const { t, dir } = useI18n();

  const isRTL = dir === "rtl";

  useEffect(() => {
    fetch("/api/logo").then((r) => r.json()).then((d) => setLogo(d.logo || "")).catch(() => {});
  }, []);

  const handleLogout = async () => {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  // Show an item when it needs no permission, or the user's role grants it.
  // Legacy fallback: if permissions weren't supplied, use the old role tiers.
  const items = (permissions
    ? allItems.filter((it) => !it.perm || it.perm.some((p) => permissions.includes(p)))
    : allItems.filter((it) => {
        if (!it.perm) return true;
        if (user.role === "admin") return true;
        if (user.role === "manager") return !it.perm.some((p) => ["employees", "categories", "audit", "settings"].includes(p));
        return it.perm.some((p) => ["quotes", "customers"].includes(p));
      })
  // Settings is owner-only (Riyad / Salim + designated), decided server-side —
  // never by the generic "settings" permission.
  ).filter((it) => it.href !== "/settings" || canAccessSettings)
   .filter((it) => it.href !== "/pricing" || canManagePricing)
   .filter((it) => it.href !== "/sheets" || canManagePricing)
   .filter((it) => it.href !== "/catalog" || canManageCatalog)
   .filter((it) => it.href !== "/foreman" || canAccessForeman)
   .filter((it) => it.href !== "/store" || canAccessStore)
   .filter((it) => it.href !== "/employees" || canManageEmployees)
   // The owner-audit page is private to the owner (civil id 2016).
   .filter((it) => it.href !== "/owner-audit" || user.civilId === "2016");

  // Company-wide customization (set in Settings): hide chosen items and apply a
  // custom order. Protected items (dashboard, Settings) are never hidden so the
  // menu can always be restored.
  const hiddenSet = new Set((menuHidden || []).filter((h) => !MENU_PROTECTED.has(h)));
  let orderedItems = items.filter((it) => !hiddenSet.has(it.href));
  if (menuOrder && menuOrder.length) {
    const idx = new Map(menuOrder.map((h, i) => [h, i] as const));
    orderedItems = [...orderedItems].sort((a, b) => (idx.get(a.href) ?? 999) - (idx.get(b.href) ?? 999));
  }

  const content = (
    <>
      <div className="p-5 border-b border-gray-200 dark:border-gray-700 shrink-0">
        {logo ? (
          <div className="flex items-center gap-3">
            <img src={logo} alt="Logo" className="w-10 h-10 object-contain" />
            <div>
              <h1 className="text-lg font-black tracking-tight text-gray-900 dark:text-white">homex</h1>
              <p className="text-[9px] tracking-[0.12em] uppercase text-gray-400 font-medium font-mono-en">
                Quotation System
              </p>
            </div>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-black tracking-tight text-gray-900 dark:text-white">homex</h1>
            <p className="text-[10px] tracking-[0.12em] uppercase text-gray-400 font-medium mt-0.5 font-mono-en">
              Quotation System
            </p>
          </>
        )}
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1">
        {/* Scan the project barcode straight from the menu — opens the camera
            and jumps to the scanned project. Available to every user. */}
        <BarcodeScanner className="flex items-center gap-3 w-full px-3 py-2.5 mb-1 rounded text-sm font-semibold bg-teal-600 text-white hover:bg-teal-700 transition-colors" />

        {orderedItems.map((item) => {
          const isActive = pathname === item.href ||
            (item.href !== "/" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded text-sm font-semibold transition-colors",
                isActive
                  ? "bg-gray-900 text-white dark:bg-gray-600"
                  : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-white"
              )}
            >
              <item.icon className="w-[18px] h-[18px]" />
              {t(item.labelKey)}
            </Link>
          );
        })}

      </nav>

      <div className="p-4 border-t border-gray-200 dark:border-gray-700 shrink-0">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-9 h-9 rounded-full bg-gray-900 dark:bg-gray-600 text-white flex items-center justify-center text-sm font-bold">
            {user.name.charAt(0)}
          </div>
          <Link href="/profile" onClick={() => setMobileOpen(false)} className="flex-1 min-w-0">
            <p className="text-sm font-bold text-gray-900 dark:text-white truncate hover:underline">{user.name}</p>
            <p className="text-[11px] text-gray-400 font-mono-en">
              {ROLE_KEYS[user.role] ? t(ROLE_KEYS[user.role]) : user.role}
            </p>
          </Link>
        </div>
        <LanguageToggle />
        <DarkModeToggle />
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors font-semibold"
        >
          <LogOut className="w-4 h-4" />
          {t("logout")}
        </button>
        <SidebarUpdate />
      </div>
    </>
  );

  return (
    <>
      {/* Phone overlay backdrop (the ☰ toggle now lives in the page top bar). */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={cn(
          "fixed top-0 h-full w-64 bg-white dark:bg-gray-800 flex flex-col z-40 transition-transform no-print",
          isRTL
            ? "right-0 border-l border-gray-200 dark:border-gray-700 translate-x-full"
            : "left-0 border-r border-gray-200 dark:border-gray-700 -translate-x-full",
          // Phone: shown only while the overlay is open.
          mobileOpen && "max-lg:translate-x-0",
          // Desktop: shown unless collapsed.
          collapsed ? (isRTL ? "lg:translate-x-full" : "lg:-translate-x-full") : "lg:translate-x-0"
        )}
      >
        {content}
      </aside>
    </>
  );
}
