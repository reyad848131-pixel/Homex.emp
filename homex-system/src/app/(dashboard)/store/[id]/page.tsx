import { notFound } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { canUseStore } from "@/lib/store-access";
import { ProductDetailClient } from "./product-client";

export default async function StoreProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getAuth();
  const user = session?.user as { id: string; role?: string } | undefined;
  if (!user || !(await canUseStore(String(user.role || ""), user.id))) notFound();
  return <div className="p-4 sm:p-6"><ProductDetailClient id={id} /></div>;
}
