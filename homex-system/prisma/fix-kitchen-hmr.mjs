// One-time, idempotent data fix: kitchens were historically mislabelled
// "مطبخ MDF" in saved quote item descriptions. The correct board is HMR, and the
// wrong label was visible to customers on quotes/invoices. This rewrites the
// exact phrase "مطبخ MDF" → "مطبخ HMR" in stored descriptions.
//
// Scoped to the exact kitchen phrase only — a bare "MDF" belonging to any other
// product's material is never touched. Runs on every deploy but is self-healing:
// once migrated, the WHERE clause matches nothing and it is a no-op.
//
// Best-effort: a transient DB error here must not block a deploy, because the
// display layer (normalizeKitchenBoard / hideBackPanelFromDesc) already prevents
// any customer-facing surface from ever showing "مطبخ MDF".

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const n = await prisma.$executeRaw`
    UPDATE "quote_items"
    SET "description" = REPLACE("description", 'مطبخ MDF', 'مطبخ HMR')
    WHERE "description" LIKE '%مطبخ MDF%'
  `;
  console.log(`[fix-kitchen-hmr] updated ${n} quote item description(s)`);
}

main()
  .catch((e) => {
    // Non-fatal: log and continue so a DB hiccup never fails the build.
    console.error("[fix-kitchen-hmr] skipped (non-fatal):", e?.message || e);
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => {});
  });
