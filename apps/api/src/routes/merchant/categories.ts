// Read-only category list for the merchant product form dropdown.
// Authenticated as a merchant but not subscription-gated; the category list
// is needed even when a merchant is reviewing past products without an
// active subscription.

import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { ok } from "../../lib/respond.js";
import { requireMerchant } from "../../middleware/auth.js";

export const merchantCategoriesRouter = Router();

merchantCategoriesRouter.use(requireMerchant);

merchantCategoriesRouter.get("/", async (req, res, next) => {
  try {
    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        slug: true,
        name: true,
        iconUrl: true,
        sortOrder: true,
      },
    });
    ok(req, res, {
      categories: categories.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        icon_url: c.iconUrl,
        sort_order: c.sortOrder,
      })),
    });
  } catch (err) {
    next(err);
  }
});
