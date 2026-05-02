// Production seed.
//
// Exposes `seedProductionData(prisma)` so the dev seed (`seed-dev.ts`) can
// reuse the exact same upserts before adding fixtures on top.
//
// The script-mode invocation at the bottom only runs when this file is the
// process entry — when imported, the guard skips it.

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { fileURLToPath } from "node:url";

const SEED_ADMIN_PHONE = process.env.SEED_ADMIN_PHONE ?? "+9647700000000";
const SEED_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "Admin123!";
const SEED_ADMIN_NAME = process.env.SEED_ADMIN_NAME ?? "Souq Admin";

const CATEGORIES = [
  { slug: "electronics", name: "إلكترونيات", sortOrder: 1 },
  { slug: "fashion", name: "أزياء", sortOrder: 2 },
  { slug: "home", name: "المنزل", sortOrder: 3 },
  { slug: "beauty", name: "العناية والجمال", sortOrder: 4 },
  { slug: "groceries", name: "البقالة", sortOrder: 5 },
];

export async function seedProductionData(prisma: PrismaClient): Promise<void> {
  // Admin user (idempotent on phone)
  const existing = await prisma.user.findUnique({ where: { phone: SEED_ADMIN_PHONE } });
  if (!existing) {
    const passwordHash = await bcrypt.hash(SEED_ADMIN_PASSWORD, 10);
    await prisma.user.create({
      data: {
        phone: SEED_ADMIN_PHONE,
        passwordHash,
        fullName: SEED_ADMIN_NAME,
        role: "admin",
        isActive: true,
      },
    });
    // eslint-disable-next-line no-console
    console.log(`✓ admin user seeded: ${SEED_ADMIN_PHONE}`);
  } else {
    // eslint-disable-next-line no-console
    console.log(`• admin user exists: ${SEED_ADMIN_PHONE}`);
  }

  // Default subscription plan (idempotent on code)
  const planExists = await prisma.subscriptionPlan.findUnique({ where: { code: "standard" } });
  if (!planExists) {
    await prisma.subscriptionPlan.create({
      data: {
        code: "standard",
        name: "الخطة الأساسية",
        description: "اشتراك شهري لظهور المتجر للعملاء",
        priceMonthly: "25000.00",
        billingInterval: "monthly",
        features: { max_products: 1000, max_orders: null },
        isActive: true,
      },
    });
    // eslint-disable-next-line no-console
    console.log("✓ standard subscription plan seeded");
  } else {
    // eslint-disable-next-line no-console
    console.log("• standard subscription plan exists");
  }

  // Categories (idempotent on slug)
  for (const c of CATEGORIES) {
    const exists = await prisma.category.findUnique({ where: { slug: c.slug } });
    if (!exists) {
      await prisma.category.create({ data: { ...c, isActive: true } });
      // eslint-disable-next-line no-console
      console.log(`✓ category seeded: ${c.slug}`);
    }
  }
}

// Script-mode entry. Only runs when this file is invoked directly via tsx
// (i.e. `npm run db:seed`). When imported by seed-dev.ts the guard skips it.
const isMainModule =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  process.argv[1] === fileURLToPath(import.meta.url);

if (isMainModule) {
  const prisma = new PrismaClient();
  seedProductionData(prisma)
    // eslint-disable-next-line no-console
    .then(() => console.log("seed complete"))
    .catch((e) => {
      // eslint-disable-next-line no-console
      console.error(e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
