import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { ok } from "../../lib/respond.js";
import { AppError } from "../../lib/errors.js";
import {
  getProductById,
  getStoreBySlug,
  listCategories,
  listProductsCrossStore,
  listProductsForStore,
  listStores,
  productToCustomerDto,
  storeToCustomerDto,
} from "../../services/customer/catalog.service.js";

export const customerCatalogRouter = Router();

customerCatalogRouter.get("/categories", async (req, res, next) => {
  try {
    const categories = await listCategories({ prisma });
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

customerCatalogRouter.get("/stores", async (req, res, next) => {
  try {
    const result = await listStores(
      { prisma },
      {
        cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined,
        limit: req.query.limit,
        ...(typeof req.query.q === "string" ? { q: req.query.q } : {}),
      },
    );
    ok(
      req,
      res,
      { stores: result.rows.map(storeToCustomerDto) },
      { next_cursor: result.next_cursor, has_more: result.has_more },
    );
  } catch (err) {
    next(err);
  }
});

customerCatalogRouter.get("/stores/:slug", async (req, res, next) => {
  try {
    const slug = req.params.slug;
    if (!slug) throw new AppError("VALIDATION_001");
    const store = await getStoreBySlug({ prisma }, slug);
    ok(req, res, { store: storeToCustomerDto(store) });
  } catch (err) {
    next(err);
  }
});

customerCatalogRouter.get("/stores/:slug/products", async (req, res, next) => {
  try {
    const slug = req.params.slug;
    if (!slug) throw new AppError("VALIDATION_001");
    const result = await listProductsForStore(
      { prisma },
      slug,
      {
        cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined,
        limit: req.query.limit,
        ...(typeof req.query.category_id === "string" ? { category_id: req.query.category_id } : {}),
      },
    );
    ok(
      req,
      res,
      { products: result.rows.map(productToCustomerDto) },
      { next_cursor: result.next_cursor, has_more: result.has_more },
    );
  } catch (err) {
    next(err);
  }
});

customerCatalogRouter.get("/products", async (req, res, next) => {
  try {
    const minPrice = typeof req.query.min_price === "string" ? Number(req.query.min_price) : undefined;
    const maxPrice = typeof req.query.max_price === "string" ? Number(req.query.max_price) : undefined;
    const result = await listProductsCrossStore(
      { prisma },
      {
        cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined,
        limit: req.query.limit,
        ...(typeof req.query.q === "string" ? { q: req.query.q } : {}),
        ...(typeof req.query.category_id === "string" ? { category_id: req.query.category_id } : {}),
        ...(minPrice !== undefined && Number.isFinite(minPrice) ? { min_price: minPrice } : {}),
        ...(maxPrice !== undefined && Number.isFinite(maxPrice) ? { max_price: maxPrice } : {}),
      },
    );
    ok(
      req,
      res,
      { products: result.rows.map(productToCustomerDto) },
      { next_cursor: result.next_cursor, has_more: result.has_more },
    );
  } catch (err) {
    next(err);
  }
});

customerCatalogRouter.get("/products/:id", async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!id) throw new AppError("VALIDATION_001");
    const product = await getProductById({ prisma }, id);
    ok(req, res, { product: productToCustomerDto(product) });
  } catch (err) {
    next(err);
  }
});
