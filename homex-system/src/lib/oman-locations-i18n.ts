// English display names for Oman's governorates and wilayats. The stored value
// (customer.governorate / customer.wilayat) and all internal keys stay ARABIC —
// these maps are for DISPLAY ONLY, so an English viewer reads the place names in
// English while the data, rate keys and lookups are untouched. Unknown names
// (rare custom entries) fall back to the Arabic as-is.

const GOV_EN: Record<string, string> = {
  "مسقط": "Muscat",
  "ظفار": "Dhofar",
  "مسندم": "Musandam",
  "البريمي": "Al Buraimi",
  "الداخلية": "Al Dakhiliyah",
  "شمال الباطنة": "North Al Batinah",
  "جنوب الباطنة": "South Al Batinah",
  "جنوب الشرقية": "South Al Sharqiyah",
  "شمال الشرقية": "North Al Sharqiyah",
  "الظاهرة": "Al Dhahirah",
  "الوسطى": "Al Wusta",
};

const WILAYAT_EN: Record<string, string> = {
  // Muscat
  "مسقط": "Muscat", "مطرح": "Muttrah", "بوشر": "Bawshar", "السيب": "Seeb",
  "العامرات": "Al Amerat", "قريات": "Quriyat", "القرم": "Al Qurum", "الخوير": "Al Khuwair",
  "الغبرة": "Al Ghubrah", "غلا": "Ghala", "الأنصب": "Al Ansab", "العذيبة": "Al Azaiba",
  "روي": "Ruwi", "دارسيت": "Darsait", "الوطية": "Al Wutayyah",
  "مدينة السلطان قابوس": "Madinat Sultan Qaboos", "الحمرية": "Al Hamriyah",
  "الموالح": "Al Mawaleh", "المعبيلة": "Al Maabilah", "الخوض": "Al Khoudh",
  "الحيل": "Al Hail", "الرسيل": "Al Rusayl", "حلبان": "Halban", "الرميس": "Al Rumais",
  "الجفنين": "Al Jifnain", "الخوير الجنوبية": "Al Khuwair South",
  "مرتفعات المطار": "Airport Heights", "السيح الأحمر": "Al Seeh Al Ahmar",
  // Dhofar
  "صلالة": "Salalah", "طاقة": "Taqah", "مرباط": "Mirbat", "ثمريت": "Thumrait",
  "رخيوت": "Rakhyut", "ضلكوت": "Dalkut", "المزيونة": "Al Mazyunah", "مقشن": "Muqshin",
  "شليم وجزر الحلانيات": "Shalim & Al Hallaniyat Islands", "سدح": "Sadah",
  // Musandam
  "خصب": "Khasab", "بخاء": "Bukha", "دبا": "Dibba", "مدحاء": "Madha",
  // Al Buraimi
  "محضة": "Mahdah", "السنينة": "As Sunaynah",
  // Al Dakhiliyah
  "نزوى": "Nizwa", "سمائل": "Samail", "بهلاء": "Bahla", "أدم": "Adam",
  "الحمراء": "Al Hamra", "منح": "Manah", "إزكي": "Izki", "بدبد": "Bidbid",
  "الجبل الأخضر": "Jabal Akhdar", "تنوف": "Tanuf",
  // North Al Batinah
  "صحار": "Sohar", "شناص": "Shinas", "لوى": "Liwa", "صحم": "Saham",
  "الخابورة": "Al Khaburah", "السويق": "As Suwayq",
  // South Al Batinah
  "الرستاق": "Ar Rustaq", "العوابي": "Al Awabi", "نخل": "Nakhal",
  "وادي المعاول": "Wadi Al Maawil", "بركاء": "Barka", "المصنعة": "Al Musannah",
  // South Al Sharqiyah
  "صور": "Sur", "جعلان بني بو علي": "Jalan Bani Bu Ali",
  "جعلان بني بو حسن": "Jalan Bani Bu Hasan", "الكامل والوافي": "Al Kamil Wal Wafi",
  "مصيرة": "Masirah",
  // North Al Sharqiyah
  "إبراء": "Ibra", "المضيبي": "Al Mudaybi", "بدية": "Bidiyah", "القابل": "Al Qabil",
  "وادي بني خالد": "Wadi Bani Khalid", "دماء والطائيين": "Dima Wa Taiyin",
  // Al Dhahirah
  "عبري": "Ibri", "ينقل": "Yanqul", "ضنك": "Dank",
  // Al Wusta
  "هيماء": "Haima", "محوت": "Mahout", "الدقم": "Duqm", "الجازر": "Al Jazer",
};

export function govLabel(ar: string | null | undefined, locale: string): string {
  if (!ar) return "";
  return locale === "en" ? (GOV_EN[ar] || ar) : ar;
}

export function wilayatLabel(ar: string | null | undefined, locale: string): string {
  if (!ar) return "";
  return locale === "en" ? (WILAYAT_EN[ar] || ar) : ar;
}
