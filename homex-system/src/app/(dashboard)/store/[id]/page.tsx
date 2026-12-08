import { notFound } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { ProductDetailClient } from "./product-client";

export default async function StoreProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getAuth();
  const user = session?.user as { role?: string } | undefined;
  if (!user || !(await userCan(String(user.role || ""), "store"))) notFound();
  return <div className="p-4 sm:p-6"><ProductDetailClient id={id} /></div>;
}
