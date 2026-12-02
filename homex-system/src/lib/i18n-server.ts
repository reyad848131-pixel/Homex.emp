import { cookies } from "next/headers";

// Server-side message translation. The UI (client) uses the i18n provider, but
// API routes and server components can't — they read the `locale` cookie that
// the provider mirrors, and translate with the dictionary below.
//
// The dictionary is keyed BY THE ARABIC STRING itself: an API route keeps its
// readable Arabic message in code and wraps it with tm(...), and any string not
// in the dictionary falls back to Arabic safely. This covers error/alert and
// notification messages shown to employees — NOT customer-facing documents
// (PDF invoices/quotes) or exported file content, which stay Arabic by design.

export type Locale = "ar" | "en";

export async function getLocale(): Promise<Locale> {
  try {
    const c = await cookies();
    return c.get("locale")?.value === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

const EN: Record<string, string> = {
  // ── Auth / permissions ──
  "غير مصرّح": "Unauthorized",
  "غير موجود": "Not found",
  "بيانات ناقصة": "Missing data",
  "خطأ في الخادم": "Server error",
  "خطأ في السيرفر": "Server error",
  "خطأ غير معروف": "Unknown error",
  "إدارة المستخدمين مخصّصة للمالكين فقط": "User management is for owners only",
  "هذه الصفحة خاصة بالمالك فقط": "This page is for the owner only",
  "غير مصرّح بتعديل الأسعار — الأسعار المعتمدة فقط": "Not allowed to edit prices — approved prices only",
  "غير مصرّح بتعديل الأسعار": "Not allowed to edit prices",
  "غير مصرّح بتعديل الكتالوج": "Not allowed to edit the catalog",
  "غير مصرّح بإنشاء عروض": "Not allowed to create quotes",
  "غير مصرّح بالوصول للإعدادات": "Not allowed to access settings",
  "غير مصرّح — رياض وسالم فقط": "Not allowed — Riyad and Salim only",
  "غير مصرّح — تعديل لوحة التوصيلات للمالك والمحرّر المحدّد فقط": "Not allowed — editing the delivery board is for the owner and the designated editor only",
  "ليس لديك صلاحية حذف العروض": "You don't have permission to delete quotes",
  "إصدار الفواتير يتطلب صلاحية الفواتير": "Issuing invoices requires the invoices permission",
  "تسجيل الدفعات يتطلب صلاحية الدفعات": "Recording payments requires the payments permission",

  // ── Validation ──
  "الاسم مطلوب": "Name is required",
  "اسم الزبون مطلوب": "Customer name is required",
  "اسم العميل مطلوب": "Customer name is required",
  "id مطلوب": "id is required",
  "itemId مطلوب": "itemId is required",
  "quotationId مطلوب": "quotationId is required",
  "رقم الهاتف مطلوب": "Phone number is required",
  "الاسم ورقم الهاتف مطلوبان": "Name and phone number are required",
  "المحافظة والولاية مطلوبتان": "Governorate and wilayat are required",
  "الاسم أو رقم الهاتف مطلوب": "Name or phone number is required",
  "المورد مطلوب": "Supplier is required",
  "المورد غير موجود": "Supplier not found",
  "العميل غير موجود": "Customer not found",
  "الصنف غير موجود": "Item not found",
  "الكوتيشن غير موجود أو محذوف": "Quote not found or deleted",
  "لا يوجد عميل هدف": "No target customer",
  "لم يتم العثور على عميل بهذا الاسم أو رقم الهاتف": "No customer found with this name or phone number",
  "حالة غير صحيحة": "Invalid status",
  "حالة غير صالحة": "Invalid status",
  "تاريخ غير صالح": "Invalid date",
  "تاريخ التسليم غير صالح": "Invalid delivery date",
  "تاريخ التسليم مطلوب": "Delivery date is required",
  "الكمية غير صحيحة": "Invalid quantity",
  "المبلغ غير صحيح": "Invalid amount",
  "أدخل مبلغًا صحيحًا": "Enter a valid amount",
  "سعر غير صالح": "Invalid price",
  "المبلغ يتجاوز المتبقي": "The amount exceeds the remaining balance",
  "أدخل مبلغ الفاتورة أو أصنافها": "Enter the invoice amount or its items",
  "أدخل رقم تواصل أو رسالة": "Enter a contact number or a message",
  "رتبة غير معروفة": "Unknown role",
  "اسم الرتبة مطلوب": "Role name is required",

  // ── Quotations / contracts ──
  "يجب اعتماد العرض أولاً": "The quote must be approved first",
  "يجب اعتماد العرض أولاً قبل تحويله لعقد": "The quote must be approved before converting it to a contract",
  "لا يمكن تعديل بنود عرض معتمد أو مفوتر أو له دفعات": "Can't edit items of an approved, invoiced or paid quote",
  "سبب التعديل مطلوب لتعديل عرض مفوتر": "An edit reason is required to edit an invoiced quote",
  "لا يمكن حذف عرض صدرت له فاتورة — ألغِ الفاتورة أولاً": "Can't delete a quote that has an invoice — cancel the invoice first",
  "العرض موقّع مسبقاً": "The quote is already signed",
  "تم تحويله مسبقاً": "Already converted",
  "التوقيع غير صالح": "Invalid signature",
  "تم إصدار فاتورة لهذا العرض مسبقاً": "An invoice was already issued for this quote",
  "تعذّر إصدار رقم فاتورة فريد": "Couldn't issue a unique invoice number",
  "الطلب مرتبط بهذا العميل بالفعل": "The order is already linked to this customer",
  "حدث خطأ أثناء حفظ العرض": "An error occurred while saving the quote",
  "لا يمكن حذف عميل لديه عروض أسعار": "Can't delete a customer who has quotes",
  "لا يوجد رصيد للصرف": "No balance to spend",
  "لا توجد أصناف": "No items",
  "لا يوجد عناصر": "No items",
  "لا عناصر": "No items",
  "لا يوجد تغيير": "No change",
  "لا تغيير": "No change",

  // ── Employees / roles ──
  "لا يمكنك تخفيض دورك أو تعطيل حسابك": "You can't lower your own role or disable your account",
  "لا يمكن تعطيل أو تخفيض آخر مدير في النظام": "Can't disable or demote the last admin",
  "لا يمكن تعديل رتبة النظام": "Can't edit a system role",
  "لا يمكن حذف رتبة النظام": "Can't delete a system role",

  // ── Login ──
  "أدخل الرقم المدني وكلمة المرور": "Enter the civil ID and password",
  "تم قفل الحساب مؤقتاً بسبب محاولات دخول خاطئة كثيرة": "Account temporarily locked due to too many failed login attempts",
  "رقم مدني أو كلمة مرور غير صحيحة": "Incorrect civil ID or password",
  "كلمة المرور الحالية غير صحيحة": "Current password is incorrect",
  "محاولات كثيرة، حاول لاحقاً": "Too many attempts, try again later",
  "محاولات كثيرة، حاول بعد قليل": "Too many attempts, try again shortly",

  // ── Uploads / media ──
  "نوع الملف غير مدعوم. استخدم PNG أو JPG أو WebP": "Unsupported file type. Use PNG, JPG or WebP",
  "حجم الملف كبير جداً. الحد الأقصى 500KB": "File is too large. Maximum 500KB",
  "حجم الصورة كبير جداً": "Image is too large",
  "تعذّر رفع الصورة": "Couldn't upload the image",
  "لم يُرفع ملف": "No file uploaded",
  "الملف فارغ": "File is empty",
  "تعذّر قراءة الملف": "Couldn't read the file",
  "لم يتم ربط Cloudinary بعد — أضف المفاتيح في Vercel": "Cloudinary isn't linked yet — add the keys in Vercel",

  // ── Attendance / foreman ──
  "تعديل أيام سابقة مسموح لرياض وسالم فقط": "Editing past days is allowed for Riyad and Salim only",
  "سبب التعديل مطلوب": "An edit reason is required",

  // ── Service requests / leads (notification & reply) ──
  "تعذّر إرسال الطلب، حاول لاحقاً": "Couldn't send the request, try again later",

  // ── Purchasing / curtains ──
  "رقم الطلب": "Order number",
  "طلب مرتبط بكوتيشن — يُحذف من الكوتيشن": "This order is linked to a quote — delete it from the quote",

  // ── Import / passcodes ──
  "كلمة سر الاستيراد مطلوبة": "Import passcode is required",
  "كلمة السر قصيرة (4 أحرف على الأقل)": "Passcode too short (at least 4 characters)",
  "كلمة المرور يجب أن تكون 4 خانات على الأقل": "Password must be at least 4 characters",
  "كلمة المرور غير صحيحة": "Incorrect password",
  "كلمة السر الحالية غير صحيحة": "Current passcode is incorrect",
  "مفتاح الاسترجاع قصير (8 أحرف على الأقل)": "Recovery key too short (at least 8 characters)",
  "لا يوجد مفتاح استرجاع معيّن": "No recovery key is set",
  "مفتاح الاسترجاع غير صحيح": "Incorrect recovery key",
  "لا توجد طلبات في هذه الدفعة": "No orders in this batch",
  "ما لقيت عمود للعميل — لازم عمود: رقم الكوتيشن أو الهاتف أو الاسم": "No customer column found — a column is required: quote number, phone, or name",

  // ── Item tasks / issues ──
  "itemId أو open مطلوب": "itemId or open is required",
  "itemId والملاحظة مطلوبان": "itemId and the note are required",
};

export function tm(msg: string, locale: Locale): string {
  return locale === "en" ? (EN[msg] ?? msg) : msg;
}

// Convenience: reads the locale cookie itself, so call sites don't need to
// thread a locale variable — `error: await tmsg("غير مصرّح")`.
export async function tmsg(msg: string): Promise<string> {
  return tm(msg, await getLocale());
}
