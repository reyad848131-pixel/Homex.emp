import { notFound } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { WorkerDetailClient } from "./worker-detail-client";

// Worker profile page: documents (passport / ID / visa) with expiry status,
// plus notes. Only users with the "workers" permission may open it.
export default async function WorkerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getAuth();
  const user = session?.user as { role?: string } | undefined;
  if (!user || !userCan(String(user.role || ""), "workers")) notFound();

  return (
    <div className="p-4 sm:p-6">
      <WorkerDetailClient id={id} />
    </div>
  );
}
