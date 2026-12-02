// Auto-built item descriptions are generated in Arabic by the quote builders
// (e.g. "مطبخ MDF - شكل حرف L - 6م - إضاءة ×3"). For an English viewer we
// translate the KNOWN builder vocabulary token-by-token, so the accountant reads
// the items in English on screen and in documents. Free-text notes the user
// typed and open-ended accessory part names are left as-is (we only know the
// fixed vocabulary). Longest phrases are replaced first to avoid partial hits.

const PHRASES: [string, string][] = [
  // ── multi-word (must come before their single words) ──
  ["طاولة تلفزيون مع كلادينج", "TV table with cladding"],
  ["طاولة تلفزيون أرضية", "Floor TV table"],
  ["طاولة مذاكرة", "Study table"],
  ["غرفة غسيل", "Laundry room"],
  ["طقم جلوس", "Sofa set"],
  ["موتور كهربائي", "Electric motor"],
  ["أرجل ألمنيوم", "Aluminium legs"],
  ["أرجل خشبية", "Wooden legs"],
  ["اكسسوارات المطبخ", "Kitchen accessories"],
  ["إكسسوارات المطبخ", "Kitchen accessories"],
  ["جزيرة صغيرة", "Small island"],
  ["جزيرة كبيرة", "Large island"],
  ["زجاج ستوريج", "Storage glass"],
  ["مطبخ MDF", "Kitchen MDF"],
  ["كوفي كورنر", "Coffee corner"],
  ["شكل حرف", ""],
  // ── single words ──
  ["اكسسوارات", "Accessories"],
  ["إكسسوارات", "Accessories"],
  ["المطبخ", "the kitchen"],
  ["مطبخ", "Kitchen"],
  ["بانتري", "Pantry"],
  ["خزانة", "Wardrobe"],
  ["ستائر", "Curtains"],
  ["سرير", "Bed"],
  ["كلادينج", "Cladding"],
  ["بارتشن", "Partition"],
  ["كومودينو", "Nightstand"],
  ["تسريحة", "Dressing table"],
  ["إضاءة", "Lighting"],
  ["اضاءة", "Lighting"],
  ["ستوريج", "Storage"],
  ["زجاج", "Glass"],
  ["عادية", "Standard"],
  ["خشب", "Wood"],
  ["قماش", "Fabric"],
  ["درج", "Drawer"],
  ["سلة", "Basket"],
  ["صغيرة", "small"],
  ["كبيرة", "large"],
];

export function translateItemDesc(desc: string | null | undefined, locale: string): string {
  if (!desc || locale !== "en") return desc || "";
  // Arabic-Indic digits → Latin (some fixed labels like glass heights use them).
  let s = desc.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  for (const [ar, en] of PHRASES) s = s.split(ar).join(en);
  // Units — order matters: compound units before the bare metre.
  s = s.split("م.ط").join("RM");       // linear/running metre
  s = s.replace(/(\d)\s*سم/g, "$1 cm"); // centimetre
  s = s.replace(/(\d)\s*م²/g, "$1 m²"); // square metre
  s = s.replace(/(\d)\s*م(?![؀-ۿ²])/g, "$1 m"); // bare metre after a number
  s = s.split("،").join(", ");          // Arabic comma in accessory lists
  // tidy up doubled spaces left by removed tokens (e.g. "شكل حرف")
  s = s.replace(/\s{2,}/g, " ").replace(/\s+-\s+-\s+/g, " - ").trim();
  return s;
}
