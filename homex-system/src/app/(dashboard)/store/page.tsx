import { notFound } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { StoreClient } from "./store-client";

// The store / warehouse: barcode-driven product inventory. Requires the "store"
// permission (store keeper + managers).
export default async function StorePage() {
  const session = await getAuth();
  const user = session?.user as { role?: string } | undefined;
  if (!user || !(await userCan(String(user.role || ""), "store"))) notFound();
  return <div className="p-4 sm:p-6"><StoreClient /></div>;
}
