import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { canManageEmployees } from "@/lib/employees-access";

// User management (creating accounts, roles & permissions) is owner-only —
// Riyad and Salim. Anyone else who reaches /employees is sent back to the
// dashboard. (The sidebar already hides the item from them; this guards the
// direct URL too.)
export default async function EmployeesLayout({ children }: { children: React.ReactNode }) {
  const session = await getAuth();
  const civilId = (session?.user as any)?.civilId;
  if (!civilId || !canManageEmployees(civilId)) redirect("/");
  return <>{children}</>;
}
