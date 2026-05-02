// Development seed — populates a local database with realistic Iraqi-market
// fixtures so Stage 4 (storefront) and Stage 5 (payments) have something to
// render and click around.
//
// Hard-fails on production. Idempotent: re-running upserts in place.
//
// Usage:
//   docker compose up -d postgres
//   npm run db:migrate -w @souq/api      # if not already applied
//   npm run db:seed-dev -w @souq/api
//
// What gets created (on top of the existing production seed):
//   - 7 merchants  (4 verified+active, 1 verified+expired sub, 1 pending,
//                   1 suspended)
//   - 5 stores     (one per non-pending verified merchant + the suspended
//                   merchant has a hidden store; the pending merchant has
//                   no store yet, mirroring the real onboarding flow)
//   - ~55 products distributed across the 5 categories
//   - 3 customers  (OTP-only, no password)

import { PrismaClient, type VerificationStatus } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import { seedProductionData } from "./seed.js";

if (process.env.NODE_ENV === "production") {
  // eslint-disable-next-line no-console
  console.error("seed-dev MUST NOT run against production (NODE_ENV=production)");
  process.exit(1);
}

const TEST_PASSWORD = "Test123!";

type MerchantState =
  | "verified-active"
  | "verified-expired"
  | "pending"
  | "suspended";

interface MerchantSeed {
  phone: string;
  fullName: string;
  businessName: string;
  storeSlug: string;
  storeName: string;
  storeDescription: string;
  categorySlug: string;
  state: MerchantState;
  productNames: string[];
}

const MERCHANTS: MerchantSeed[] = [
  // ── 4 verified + active ────────────────────────────────────────────────
  {
    phone: "+9647700000001",
    fullName: "أحمد علي الأمين",
    businessName: "متجر الأمين",
    storeSlug: "al-amin",
    storeName: "متجر الأمين",
    storeDescription: "أدوات منزلية ومستلزمات المطبخ بأسعار مناسبة لكل بيت عراقي.",
    categorySlug: "home",
    state: "verified-active",
    productNames: [
      "طقم أواني ستانلس ستيل ١٠ قطع",
      "مكنسة كهربائية بشفط قوي",
      "مكواة بخار سيراميك",
      "قلاية هوائية ٥ لتر",
      "خلاط كهربائي متعدد السرعات",
      "كيتل كهربائي ستانلس ستيل",
      "طقم سكاكين مطبخ ٦ قطع",
      "سجادة صلاة فاخرة",
      "أباجورة LED للمكتب",
      "ساعة حائط كلاسيكية",
      "طقم قهوة عربي",
    ],
  },
  {
    phone: "+9647700000002",
    fullName: "محمد سعد النجار",
    businessName: "بيت العطور",
    storeSlug: "beit-otoor",
    storeName: "بيت العطور",
    storeDescription: "عطور أصلية وبخور عربي فاخر — توصيل لكل المحافظات.",
    categorySlug: "beauty",
    state: "verified-active",
    productNames: [
      "عطر شانيل بلو رجالي ١٠٠ مل",
      "عطر ديور سوفاج",
      "بخور عربي فاخر ٢٥٠ غ",
      "كريم ترطيب نيفيا",
      "سيروم فيتامين سي",
      "ماسك للبشرة بالطين",
      "أحمر شفاه ماك ماتيه",
      "زيت أرغان للشعر",
      "صبغة شعر لوريال",
      "عطر شرقي ٣٠ مل",
      "كريم واقي شمس SPF50",
      "ميك أب فاونديشن",
    ],
  },
  {
    phone: "+9647700000003",
    fullName: "حسين كريم البغدادي",
    businessName: "إلكترونيات بغداد",
    storeSlug: "baghdad-electronics",
    storeName: "إلكترونيات بغداد",
    storeDescription: "هواتف ولابتوبات وإكسسوارات أصلية بضمان وكيل.",
    categorySlug: "electronics",
    state: "verified-active",
    productNames: [
      "هاتف آيفون ١٥ برو ٢٥٦ جيجا",
      "سماعة بلوتوث JBL Charge 5",
      "تلفزيون سامسونج ٥٥ بوصة 4K",
      "لابتوب HP ProBook i7",
      "ساعة آبل ووتش الجيل ٩",
      "شاحن سريع ٦٥ واط",
      "كاميرا كانون EOS R6",
      "سماعة AirPods Pro",
      "ماوس لاسلكي لوجيتك MX",
      "تابلت سامسونج جالكسي تاب",
      "باور بانك ٢٠٠٠٠ مللي أمبير",
    ],
  },
  {
    phone: "+9647700000004",
    fullName: "زينب جاسم النور",
    businessName: "أزياء النور",
    storeSlug: "azya-noor",
    storeName: "أزياء النور",
    storeDescription: "عبايات وفساتين رجالية ونسائية بتصاميم محتشمة وعصرية.",
    categorySlug: "fashion",
    state: "verified-active",
    productNames: [
      "عباية كتان مطرزة",
      "حجاب حريري فاخر",
      "فستان سهرة طويل",
      "ثوب عراقي رجالي",
      "حذاء جلدي رسمي",
      "حقيبة يد نسائية",
      "قميص قطني رجالي",
      "بنطلون جينز مستقيم",
      "تيشيرت كاجوال",
      "جاكيت شتوي",
      "شال صوف",
      "حزام جلد طبيعي",
    ],
  },

  // ── 1 verified + expired subscription (7 days ago) ─────────────────────
  {
    phone: "+9647700000005",
    fullName: "فاطمة محمد أم محمد",
    businessName: "مطبخ الست أم محمد",
    storeSlug: "matbakh-um-mohammed",
    storeName: "مطبخ الست أم محمد",
    storeDescription: "تمور ومكسرات وعسل وكل أساسيات المطبخ بجودة منزلية.",
    categorySlug: "groceries",
    state: "verified-expired",
    productNames: [
      "تمر خلاص ١ كيلو",
      "زيت زيتون عضوي ٥٠٠ مل",
      "مكسرات مشكلة ٥٠٠ غ",
      "عسل سدر طبيعي ٥٠٠ غ",
      "أرز بسمتي ٥ كيلو",
      "رب البندورة الخالص",
      "بهارات مشكلة",
      "شاي سيلاني فاخر",
      "قهوة عربية محمصة",
      "زعفران إيراني ١ غ",
    ],
  },

  // ── 1 pending verification (no store, no subscription) ─────────────────
  {
    phone: "+9647700000006",
    fullName: "علي حسن المنتظر",
    businessName: "نشاط بانتظار التحقق",
    storeSlug: "pending-store",
    storeName: "—",
    storeDescription: "",
    categorySlug: "home",
    state: "pending",
    productNames: [],
  },

  // ── 1 suspended (verified but is_active=false) ─────────────────────────
  {
    phone: "+9647700000007",
    fullName: "كريم حميد المعلَّق",
    businessName: "متجر معلَّق",
    storeSlug: "suspended-store",
    storeName: "متجر معلَّق",
    storeDescription: "هذا المتجر معلَّق إدارياً — لاختبار الحالات.",
    categorySlug: "fashion",
    state: "suspended",
    productNames: [
      "قميص رجالي قطني",
      "بنطلون جينز",
      "حذاء رياضي",
    ],
  },
];

const CUSTOMER_PHONES = [
  "+9647710000001",
  "+9647710000002",
  "+9647710000003",
];

const ADMIN_PHONE = process.env.SEED_ADMIN_PHONE ?? "+9647700000000";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "Admin123!";

// ────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────

/** Deterministic product slug from (storeSlug, name) so re-runs upsert in place. */
function productSlug(storeSlug: string, name: string): string {
  const h = createHash("sha256").update(`${storeSlug}:${name}`).digest("hex");
  return `p-${h.slice(0, 14)}`;
}

/**
 * Realistic Iraqi prices keyed off name length so they're stable across runs
 * (no price thrash on reseed) but still varied. Range: 10,000 – 250,000 IQD,
 * rounded to the nearest 250 for readability.
 */
function priceFor(name: string): number {
  const h = createHash("sha256").update(name).digest();
  // Take the first 4 bytes as an unsigned 32-bit int → deterministic.
  const n = h.readUInt32BE(0);
  const raw = 10000 + (n % 240000);
  return Math.floor(raw / 250) * 250;
}

/** 15% out-of-stock; otherwise 1–50 — deterministic per name. */
function stockFor(name: string): number {
  const h = createHash("sha256").update(name).digest();
  const lottery = h.readUInt8(4) % 100;
  if (lottery < 15) return 0;
  return (h.readUInt8(5) % 50) + 1;
}

/** ~80% active. */
function isActiveFor(name: string): boolean {
  const h = createHash("sha256").update(name).digest();
  return h.readUInt8(6) % 100 < 80;
}

/** Picsum keyed off the product id so URLs are stable across reseed. */
function imagesFor(productId: string): string[] {
  return [
    `https://picsum.photos/seed/${productId}-0/600/600`,
    `https://picsum.photos/seed/${productId}-1/600/600`,
  ];
}

function verificationStatusFor(state: MerchantState): VerificationStatus {
  return state === "pending" ? "pending" : "verified";
}

function bannerLabel(state: MerchantState): string {
  switch (state) {
    case "verified-active":  return "اشتراك نشط (٣٠ يوم متبقية)";
    case "verified-expired": return "اشتراك منتهي (انتهى منذ ٧ أيام)";
    case "pending":          return "بانتظار التحقق — لا يستطيع الدخول";
    case "suspended":        return "حساب معلَّق — لا يستطيع الدخول";
  }
}

// ────────────────────────────────────────────────────────────────────────
// Main
// ────────────────────────────────────────────────────────────────────────

const prisma = new PrismaClient();

async function main(): Promise<void> {
  // eslint-disable-next-line no-console
  console.log("→ Running production seed first (admin + plan + categories)...");
  await seedProductionData(prisma);

  // eslint-disable-next-line no-console
  console.log("\n→ Seeding dev fixtures...");

  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);

  const cats = await prisma.category.findMany({
    where: { slug: { in: ["electronics", "fashion", "home", "beauty", "groceries"] } },
  });
  const catIdBySlug = new Map(cats.map((c) => [c.slug, c.id] as const));

  const standardPlan = await prisma.subscriptionPlan.findUnique({ where: { code: "standard" } });
  if (!standardPlan) throw new Error("standard subscription plan missing — production seed didn't run");

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  const merchantSummary: { name: string; phone: string; status: string }[] = [];
  let totalProducts = 0;

  for (const m of MERCHANTS) {
    // ── User ─────────────────────────────────────────────────────────────
    const user = await prisma.user.upsert({
      where: { phone: m.phone },
      update: {
        passwordHash,
        fullName: m.fullName,
        role: "merchant",
        isActive: m.state !== "suspended",
      },
      create: {
        phone: m.phone,
        passwordHash,
        fullName: m.fullName,
        role: "merchant",
        isActive: m.state !== "suspended",
      },
    });

    // ── Merchant profile ─────────────────────────────────────────────────
    const verificationStatus = verificationStatusFor(m.state);
    const merchant = await prisma.merchant.upsert({
      where: { userId: user.id },
      update: {
        businessName: m.businessName,
        businessPhone: m.phone,
        verificationStatus,
        verifiedAt: verificationStatus === "verified" ? new Date() : null,
        rejectionReason: null,
        deletedAt: null,
      },
      create: {
        userId: user.id,
        businessName: m.businessName,
        businessPhone: m.phone,
        verificationStatus,
        ...(verificationStatus === "verified" ? { verifiedAt: new Date() } : {}),
      },
    });

    // ── Subscription ─────────────────────────────────────────────────────
    // Pending merchants: no subscription. Everyone else gets one. Deletes
    // first so re-runs don't pile up subscription rows.
    if (m.state !== "pending") {
      await prisma.subscription.deleteMany({ where: { merchantId: merchant.id } });
      if (m.state === "verified-expired") {
        await prisma.subscription.create({
          data: {
            merchantId: merchant.id,
            planId: standardPlan.id,
            status: "expired",
            startsAt: new Date(now - 37 * day),
            expiresAt: new Date(now - 7 * day),
            autoRenew: false,
          },
        });
      } else {
        await prisma.subscription.create({
          data: {
            merchantId: merchant.id,
            planId: standardPlan.id,
            status: "active",
            startsAt: new Date(now),
            expiresAt: new Date(now + 30 * day),
            autoRenew: false,
          },
        });
      }
    }

    // Pending merchants stop here — no store, no products.
    if (m.state === "pending") {
      merchantSummary.push({ name: m.businessName, phone: m.phone, status: bannerLabel(m.state) });
      continue;
    }

    // ── Store ────────────────────────────────────────────────────────────
    const store = await prisma.store.upsert({
      where: { merchantId: merchant.id },
      update: {
        slug: m.storeSlug,
        name: m.storeName,
        description: m.storeDescription,
        logoUrl: `https://picsum.photos/seed/${m.storeSlug}-logo/200/200`,
        bannerUrl: `https://picsum.photos/seed/${m.storeSlug}-banner/1200/400`,
        isActive: m.state !== "suspended",
        deletedAt: null,
      },
      create: {
        merchantId: merchant.id,
        slug: m.storeSlug,
        name: m.storeName,
        description: m.storeDescription,
        logoUrl: `https://picsum.photos/seed/${m.storeSlug}-logo/200/200`,
        bannerUrl: `https://picsum.photos/seed/${m.storeSlug}-banner/1200/400`,
        isActive: m.state !== "suspended",
      },
    });

    // ── Products ─────────────────────────────────────────────────────────
    const categoryId = catIdBySlug.get(m.categorySlug);
    if (!categoryId) throw new Error(`unknown category slug for merchant ${m.phone}: ${m.categorySlug}`);

    for (const productName of m.productNames) {
      const slug = productSlug(m.storeSlug, productName);
      const price = priceFor(productName);
      const stock = stockFor(productName);
      const isActive = isActiveFor(productName);

      const product = await prisma.product.upsert({
        where: { storeId_slug: { storeId: store.id, slug } },
        update: {
          name: productName,
          description: `${productName} — منتج عالي الجودة من ${m.businessName}.`,
          price: new Decimal(price),
          stock,
          isActive,
          categoryId,
          merchantId: merchant.id,
          deletedAt: null,
        },
        create: {
          storeId: store.id,
          merchantId: merchant.id,
          categoryId,
          name: productName,
          slug,
          description: `${productName} — منتج عالي الجودة من ${m.businessName}.`,
          price: new Decimal(price),
          stock,
          images: [], // filled in below using the actual product.id so URLs stay stable
          isActive,
        },
      });

      if (product.images.length === 0) {
        await prisma.product.update({
          where: { id: product.id },
          data: { images: imagesFor(product.id) },
        });
      }

      totalProducts += 1;
    }

    merchantSummary.push({ name: m.businessName, phone: m.phone, status: bannerLabel(m.state) });
  }

  // ── Customers ──────────────────────────────────────────────────────────
  // OTP-only — no passwordHash. role=customer enforced even on re-run so
  // somebody who got promoted to merchant in another seed pass gets reverted.
  for (const phone of CUSTOMER_PHONES) {
    await prisma.user.upsert({
      where: { phone },
      update: { role: "customer", isActive: true, passwordHash: null },
      create: { phone, role: "customer", isActive: true },
    });
  }

  // ── Console summary ────────────────────────────────────────────────────
  const line = "═".repeat(64);
  // eslint-disable-next-line no-console
  console.log(`\n${line}`);
  // eslint-disable-next-line no-console
  console.log("  Souq dev seed complete");
  // eslint-disable-next-line no-console
  console.log(line);

  // eslint-disable-next-line no-console
  console.log("\nAdmin");
  // eslint-disable-next-line no-console
  console.log(`  phone:    ${ADMIN_PHONE}`);
  // eslint-disable-next-line no-console
  console.log(`  password: ${ADMIN_PASSWORD}`);
  // eslint-disable-next-line no-console
  console.log("  → http://localhost:3000/admin/login");

  // eslint-disable-next-line no-console
  console.log(`\nMerchants (password for all: ${TEST_PASSWORD})`);
  for (const s of merchantSummary) {
    // eslint-disable-next-line no-console
    console.log(`  ${s.phone}  ${s.name.padEnd(28, " ")}  ${s.status}`);
  }
  // eslint-disable-next-line no-console
  console.log("  → http://localhost:3000/merchant/login");

  // eslint-disable-next-line no-console
  console.log("\nCustomers (OTP-only — DEMO_MODE returns code in API response)");
  for (const phone of CUSTOMER_PHONES) {
    // eslint-disable-next-line no-console
    console.log(`  ${phone}`);
  }
  // eslint-disable-next-line no-console
  console.log("  → http://localhost:3000/auth/otp");

  // eslint-disable-next-line no-console
  console.log(`\nProducts created/updated: ${totalProducts}`);

  // eslint-disable-next-line no-console
  console.log("\nSample storefront URLs (Stage 4):");
  for (const m of MERCHANTS) {
    if (m.state === "verified-active") {
      // eslint-disable-next-line no-console
      console.log(`  http://localhost:3000/store/${m.storeSlug}`);
    }
  }
  // eslint-disable-next-line no-console
  console.log(`  http://localhost:3000/store/${MERCHANTS[4]?.storeSlug ?? "matbakh-um-mohammed"}  ← expired sub (hidden from /stores list)`);

  // eslint-disable-next-line no-console
  console.log("");
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
