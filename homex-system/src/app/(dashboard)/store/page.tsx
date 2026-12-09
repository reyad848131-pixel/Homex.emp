import { notFound } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { canUseStore } from "@/lib/store-access";
import { StoreClient } from "./store-client";

// The store / warehouse: barcode-driven product inventory. Requires the "store"
// permission (store keeper + managers).
export default async function StorePage() {
  const session = await getAuth();
  const user = session?.user as { id: string; role?: string } | undefined;
  if (!user || !(await canUseStore(String(user.role || ""), user.id))) notFound();
  return <div className="p-4 sm:p-6"><StoreClient /></div>;
}
