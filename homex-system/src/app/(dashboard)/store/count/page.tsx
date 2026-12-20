import { notFound } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { canUseStore } from "@/lib/store-access";
import { CountClient } from "./count-client";

// Full physical stock-count (جرد) session: count every item at once.
export default async function StoreCountPage() {
  const session = await getAuth();
  const user = session?.user as { id: string; role?: string } | undefined;
  if (!user || !(await canUseStore(String(user.role || ""), user.id))) notFound();
  return <div className="p-4 sm:p-6"><CountClient /></div>;
}
