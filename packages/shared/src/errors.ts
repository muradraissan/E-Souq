// Stable error contract. Add new codes; never rename existing ones.
// HTTP status codes documented in /docs/api-design.md §4.

export const ERROR_CODES = {
  AUTH_001: "AUTH_001", // Invalid credentials
  AUTH_002: "AUTH_002", // Token expired
  AUTH_003: "AUTH_003", // Invalid or missing token
  AUTH_004: "AUTH_004", // Insufficient role / wrong audience
  AUTH_005: "AUTH_005", // OTP rate limit exceeded
  AUTH_006: "AUTH_006", // OTP invalid or expired
  VALIDATION_001: "VALIDATION_001",
  RESOURCE_001: "RESOURCE_001",
  RESOURCE_002: "RESOURCE_002",
  CONFLICT_001: "CONFLICT_001",
  IDEMPOTENCY_001: "IDEMPOTENCY_001",
  CART_001: "CART_001",
  CART_002: "CART_002",
  CART_003: "CART_003",
  ORDER_001: "ORDER_001",
  ORDER_002: "ORDER_002",
  PAYMENT_001: "PAYMENT_001",
  PAYMENT_002: "PAYMENT_002",
  PAYMENT_003: "PAYMENT_003",
  SUBSCRIPTION_001: "SUBSCRIPTION_001",
  SUBSCRIPTION_002: "SUBSCRIPTION_002",
  STORE_001: "STORE_001",
  MERCHANT_001: "MERCHANT_001",
  RATE_LIMIT_001: "RATE_LIMIT_001",
  INTERNAL_001: "INTERNAL_001",
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

// Default Arabic, user-safe messages. Endpoints may override.
export const ERROR_MESSAGES_AR: Record<ErrorCode, string> = {
  AUTH_001: "بيانات الدخول غير صحيحة",
  AUTH_002: "انتهت صلاحية الجلسة، الرجاء تسجيل الدخول من جديد",
  AUTH_003: "الجلسة غير صالحة",
  AUTH_004: "لا تملك صلاحية الوصول",
  AUTH_005: "تم تجاوز عدد المحاولات المسموح بها، حاول لاحقاً",
  AUTH_006: "رمز التحقق غير صحيح أو منتهي الصلاحية",
  VALIDATION_001: "البيانات المدخلة غير صحيحة",
  RESOURCE_001: "العنصر غير موجود",
  RESOURCE_002: "تم حذف هذا العنصر",
  CONFLICT_001: "هذه القيمة مستخدمة مسبقاً",
  IDEMPOTENCY_001: "طلب مكرر بمعطيات مختلفة",
  CART_001: "السلة فارغة",
  CART_002: "الكمية المطلوبة غير متوفرة",
  CART_003: "السلة تحتوي على منتج من متجر غير نشط",
  ORDER_001: "لا يمكن تحديث الطلب إلى هذه الحالة",
  ORDER_002: "لا يمكن إلغاء الطلب في وضعه الحالي",
  PAYMENT_001: "خطأ في بوابة الدفع، حاول مرة أخرى",
  PAYMENT_002: "تم رفض عملية الدفع",
  PAYMENT_003: "هذا الدفع مسجل مسبقاً",
  SUBSCRIPTION_001: "اشتراك المتجر منتهي أو غير موجود",
  SUBSCRIPTION_002: "خطة الاشتراك غير متوفرة",
  STORE_001: "المتجر غير نشط حالياً",
  MERCHANT_001: "حساب التاجر بانتظار التحقق",
  RATE_LIMIT_001: "عدد كبير من الطلبات، حاول بعد قليل",
  INTERNAL_001: "حدث خطأ غير متوقع",
};

export const ERROR_HTTP_STATUS: Record<ErrorCode, number> = {
  AUTH_001: 401,
  AUTH_002: 401,
  AUTH_003: 401,
  AUTH_004: 403,
  AUTH_005: 429,
  AUTH_006: 400,
  VALIDATION_001: 400,
  RESOURCE_001: 404,
  RESOURCE_002: 410,
  CONFLICT_001: 409,
  IDEMPOTENCY_001: 409,
  CART_001: 422,
  CART_002: 422,
  CART_003: 422,
  ORDER_001: 422,
  ORDER_002: 422,
  PAYMENT_001: 502,
  PAYMENT_002: 422,
  PAYMENT_003: 409,
  SUBSCRIPTION_001: 422,
  SUBSCRIPTION_002: 422,
  STORE_001: 422,
  MERCHANT_001: 422,
  RATE_LIMIT_001: 429,
  INTERNAL_001: 500,
};
