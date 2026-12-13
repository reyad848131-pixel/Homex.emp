import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { pricingEditorIds, canManagePricing } from "@/lib/pricing-access";
import SheetsClient from "./sheets-client";

// The Wood Sheets page — set how many wood sheets each product type consumes, so
// every quotation shows the sheets it needs automatically. INTERNAL production
// data: restricted to the same managers who edit prices (the two permanent
// owners plus anyone they designate in Settings). Enforced here on the server so
// the page can't be reached by URL, and again in the sheets API for saves.
export default async function SheetsPage() {
  const session = await getAuth();
  if (!session) redirect("/login");
  const user = session.user as { id: string; civilId: string };
  const editorIds = await pricingEditorIds().catch(() => [] as string[]);
  if (!canManagePricing(user.civilId, user.id, editorIds)) redirect("/");
  return <SheetsClient />;
}
