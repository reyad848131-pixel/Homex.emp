// Auto-built item descriptions are generated in Arabic by the quote builders
// (e.g. "مطبخ HMR - شكل حرف L - 6م - إضاءة ×3"). For an English viewer we
// translate the KNOWN builder vocabulary token-by-token, so the accountant reads
// the items in English on screen and in documents. Free-text notes the user
// typed and open-ended accessory part names are left as-is (we only know the
// fixed vocabulary). Longest phrases are replaced first to avoid partial hits.

// Kitchen accessories (configurable in pricing) — keyed by their stable id so
// renaming the price list doesn't break translation. Falls back to the stored
// (Arabic) name for custom accessories that aren't in this map.
const ACCESSORY_EN: Record<string, string> = {
  "acc-spice-drawer": "Spice drawer",
  "acc-waste": "Waste basket",
  "acc-plates-hydraulic": "Hydraulic plate rack",
  "acc-plates-fixed": "Fixed plate rack",
  "acc-spice-electric": "Electric spice unit",
  "acc-supermarket-steel": "Steel pull-out pantry",
  "acc-supermarket-glass": "Glass pull-out pantry",
  "acc-cutlery": "Cutlery organizer",
  "acc-plates-drawer": "Plate organizer (drawer)",
};

// Prefers the per-accessory English name saved in Settings, then the built-in
// map for the default accessories, then the Arabic name as a last resort.
export function accessoryLabel(
  acc: { id: string; name: string; nameEn?: string },
  locale: string,
): string {
  if (locale !== "en") return acc.name;
  return (acc.nameEn && acc.nameEn.trim()) || ACCESSORY_EN[acc.id] || acc.name;
}

const PHRASES: [string, string][] = [
  // ── Kitchen accessory names (full phrases first, before single words) ──
  ["درج البهارات", "Spice drawer"],
  ["سلة المهملات", "Waste basket"],
  ["الصحون الهيدروليك", "Hydraulic plate rack"],
  ["الصحون ثابت", "Fixed plate rack"],
  ["البهارات الكتروني", "Electric spice unit"],
  ["سوبر ماركت ستانلس", "Steel pull-out pantry"],
  ["سوبر ماركت زجاجي", "Glass pull-out pantry"],
  ["منظم الملاعق والسكاكين", "Cutlery organizer"],
  ["منظم الصحون (درج)", "Plate organizer (drawer)"],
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
  ["مطبخ HMR", "Kitchen HMR"],
  // Legacy: kitchens were mislabelled MDF; always show HMR (the correct board).
  ["مطبخ MDF", "Kitchen HMR"],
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

// Kitchens were historically mislabelled "مطبخ MDF"; the correct board is HMR.
// Normalise this exact phrase (kitchens only — never a bare "MDF" that may be a
// different product's material) on EVERY render, in both languages, so legacy
// quotes never show MDF to a customer even before the stored data is migrated.
export function normalizeKitchenBoard(desc: string | null | undefined): string {
  if (!desc) return desc || "";
  return desc.split("مطبخ MDF").join("مطبخ HMR");
}

export function translateItemDesc(desc: string | null | undefined, locale: string): string {
  if (!desc) return "";
  if (locale !== "en") return normalizeKitchenBoard(desc);
  // Arabic-Indic digits → Latin (some fixed labels like glass heights use them).
  let s = normalizeKitchenBoard(desc).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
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
