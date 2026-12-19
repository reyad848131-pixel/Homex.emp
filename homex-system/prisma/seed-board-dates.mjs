// One-time, idempotent seed: the delivery board became a standalone planning
// sheet with its own board_* columns (board_date/time/days/location/notes),
// independent of the real contract delivery_* fields. This seeds those columns
// from the current delivery_* values for orders already on the board, so the
// board opens showing exactly what it showed before — then every edit on the
// board writes only to board_*, leaving the real dates untouched.
//
// Self-healing: it only fills rows that are ON the board and still have no
// board_date, so once seeded the WHERE clause matches nothing and it is a no-op.
//
// Best-effort: a transient DB error here must not block a deploy.

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const n = await prisma.$executeRaw`
    UPDATE "quotations"
    SET "board_date"     = "delivery_date",
        "board_time"     = "delivery_time",
        "board_days"     = "delivery_days",
        "board_location" = "delivery_location",
        "board_notes"    = "work_notes"
    WHERE "on_delivery_board" = true
      AND "board_date" IS NULL
      AND "delivery_date" IS NOT NULL
  `;
  console.log(`[seed-board-dates] seeded board dates for ${n} order(s)`);
}

main()
  .catch((e) => {
    // Non-fatal: log and continue so a DB hiccup never fails the build.
    console.error("[seed-board-dates] skipped (non-fatal):", e?.message || e);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
