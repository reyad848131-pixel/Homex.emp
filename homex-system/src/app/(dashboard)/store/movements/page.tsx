import { notFound } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { canUseStore } from "@/lib/store-access";
import { MovementsClient } from "./movements-client";

// Global store movement log: all stock in / out / count activity.
export default async function StoreMovementsPage() {
  const session = await getAuth();
  const user = session?.user as { id: string; role?: string } | undefined;
  if (!user || !(await canUseStore(String(user.role || ""), user.id))) notFound();
  return <div className="p-4 sm:p-6"><MovementsClient /></div>;
}
