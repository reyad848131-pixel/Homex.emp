import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { getRolePermissions } from "@/lib/permissions";
import { settingsAccessIds, canAccessSettings } from "@/lib/settings-access";
import { pricingEditorIds, canManagePricing } from "@/lib/pricing-access";
import { catalogAccessIds, canManageCatalog } from "@/lib/catalog-access";
import { foremanAccessIds, canAccessForeman } from "@/lib/foreman-access";
import { canManageEmployees } from "@/lib/employees-access";
import { storeAccessIds, canUseStoreWith } from "@/lib/store-access";
import { getSettings } from "@/lib/settings";
import { Sidebar } from "@/components/sidebar";
import { NotificationBell } from "@/components/notification-bell";
import { DashboardContent } from "@/components/dashboard-content";
import { GlobalSearch } from "@/components/global-search";
import { SessionGuard } from "@/components/session-guard";
import { SidebarProvider } from "@/components/sidebar-context";
import { SidebarToggle } from "@/components/sidebar-toggle";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAuth();
  if (!session) redirect("/login");

  const permissions = await getRolePermissions((session.user as any).role).catch(() => []);
  const su = session.user as any;
  const settingsEditors = await settingsAccessIds().catch(() => [] as string[]);
  const settingsAccess = canAccessSettings(su.civilId, su.id, settingsEditors);
  const pricingEditors = await pricingEditorIds().catch(() => [] as string[]);
  const pricingAccess = canManagePricing(su.civilId, su.id, pricingEditors);
  const catalogEditors = await catalogAccessIds().catch(() => [] as string[]);
  const catalogAccess = canManageCatalog(su.civilId, su.id, catalogEditors);
  const foremanEditors = await foremanAccessIds().catch(() => [] as string[]);
  const foremanAccess = canAccessForeman(su.civilId, su.id, foremanEditors);
  const employeesAccess = canManageEmployees(su.civilId);
  const storeEditors = await storeAccessIds().catch(() => [] as string[]);
  const storeAccess = canUseStoreWith((permissions as string[]).includes("store"), su.id, storeEditors);

  // Company-wide sidebar customization (hidden items + order), set in Settings.
  const allSettings = await getSettings().catch(() => ({} as Record<string, string>));
  const parseList = (raw: string | undefined): string[] => {
    if (!raw) return [];
    try { const a = JSON.parse(raw); return Array.isArray(a) ? a.filter((x) => typeof x === "string") : []; } catch { return []; }
  };
  const menuHidden = parseList(allSettings.menu_hidden);
  const menuOrder = parseList(allSettings.menu_order);

  return (
    <SidebarProvider>
      <div className="flex min-h-screen">
        <SessionGuard />
        <Sidebar user={session.user as any} permissions={permissions} canAccessSettings={settingsAccess} canManagePricing={pricingAccess} canManageCatalog={catalogAccess} canAccessForeman={foremanAccess} canManageEmployees={employeesAccess} canAccessStore={storeAccess} menuHidden={menuHidden} menuOrder={menuOrder} />
        <DashboardContent>
          {/* The ☰ toggle collapses/expands the sidebar on every screen size. */}
          <div className="flex items-center gap-3 mb-4 no-print">
            <SidebarToggle />
            <GlobalSearch />
            <div className="flex-1" />
            <NotificationBell />
          </div>
          {children}
        </DashboardContent>
      </div>
    </SidebarProvider>
  );
}
