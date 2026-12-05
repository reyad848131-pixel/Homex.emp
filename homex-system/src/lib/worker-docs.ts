// Shared expiry logic for worker documents (used by the compliance API, the
// profile UI and the reminder cron).

export const DOC_TYPES = ["passport", "resident_id", "visa", "labor_card", "other"] as const;

// Days until the given expiry (null if no date). Negative = already expired.
export function daysLeft(expiry: Date | string | null | undefined): number | null {
  if (!expiry) return null;
  const t = typeof expiry === "string" ? new Date(expiry).getTime() : expiry.getTime();
  return Math.ceil((t - Date.now()) / 86_400_000);
}

// Reminder stage for an expiry: 0=fine/none, 1=≤60d, 2=≤30d, 3=≤7d, 4=expired.
export function expiryStage(expiry: Date | string | null | undefined): number {
  const d = daysLeft(expiry);
  if (d === null) return 0;
  if (d < 0) return 4;
  if (d <= 7) return 3;
  if (d <= 30) return 2;
  if (d <= 60) return 1;
  return 0;
}

export type ExpiryTone = "expired" | "soon" | "valid" | "none";
export function expiryTone(expiry: Date | string | null | undefined): ExpiryTone {
  const d = daysLeft(expiry);
  if (d === null) return "none";
  if (d < 0) return "expired";
  if (d <= 60) return "soon";
  return "valid";
}
