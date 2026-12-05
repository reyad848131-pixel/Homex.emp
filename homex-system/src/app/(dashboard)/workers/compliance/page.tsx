import { notFound } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { ComplianceClient } from "./compliance-client";

// Document-compliance board: every active worker's expiring / expired documents
// in one place. Requires the "workers" permission.
export default async function CompliancePage() {
  const session = await getAuth();
  const user = session?.user as { role?: string } | undefined;
  if (!user || !(await userCan(String(user.role || ""), "workers"))) notFound();
  return <div className="p-4 sm:p-6"><ComplianceClient /></div>;
}
