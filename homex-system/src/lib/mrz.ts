// Parse the Machine-Readable Zone (MRZ) of a passport (TD3: two 44-char lines)
// from raw OCR text. Far more reliable than free-text OCR because the fields are
// at fixed positions. Returns a document number and dates in ISO form. OCR is
// imperfect, so the caller always lets the user confirm before saving.

export interface MrzResult {
  number?: string;
  expiry?: string; // ISO yyyy-mm-dd
  birth?: string;  // ISO yyyy-mm-dd
  nationality?: string;
}

// Convert a YYMMDD MRZ date. `future` picks the century: expiry dates are in the
// future (20xx); birth dates are in the past.
function yymmdd(raw: string, future: boolean): string | undefined {
  if (!/^\d{6}$/.test(raw)) return undefined;
  const yy = +raw.slice(0, 2), mm = +raw.slice(2, 4), dd = +raw.slice(4, 6);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return undefined;
  const now = new Date().getFullYear() % 100;
  let year: number;
  if (future) year = 2000 + yy;              // expiry: always this century
  else year = yy > now + 1 ? 1900 + yy : 2000 + yy; // birth: past
  return `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

export function parseMrz(text: string): MrzResult | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, "").toUpperCase().replace(/[^A-Z0-9<]/g, ""))
    .filter((l) => l.length >= 30);
  if (!lines.length) return null;

  // The TD3 data line (line 2) carries two 6-digit date groups; pick the long
  // candidate with the most digits, preferring one not starting with the name
  // line marker.
  const candidates = lines.filter((l) => (l.match(/\d/g)?.length || 0) >= 10);
  if (!candidates.length) return null;
  candidates.sort((a, b) => (b.match(/\d/g)?.length || 0) - (a.match(/\d/g)?.length || 0));
  const l2 = candidates[0].slice(0, 44).padEnd(44, "<");

  const number = l2.slice(0, 9).replace(/</g, "").replace(/O/g, "0").trim() || undefined;
  const nationality = l2.slice(10, 13).replace(/</g, "") || undefined;
  const birth = yymmdd(l2.slice(13, 19), false);
  const expiry = yymmdd(l2.slice(21, 27), true);

  if (!number && !expiry && !birth) return null;
  return { number, expiry, birth, nationality };
}
