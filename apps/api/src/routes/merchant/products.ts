import { Router } from "express";
import { ProductCreateSchema, ProductUpdateSchema } from "@souq/shared";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { ok } from "../../lib/respond.js";
import { requireMerchant } from "../../middleware/auth.js";
import { requireActiveSubscription } from "../../middleware/requireActiveSubscription.js";
import {
  createProductForMerchant,
  getProductForMerchant,
  listProductsForMerchant,
  productToDto,
  softDeleteProductForMerchant,
  updateProductForMerchant,
} from "../../services/merchant/products.service.js";
import { productImagesUploader, validateAndFinalizeImages } from "../../lib/upload.js";

export const merchantProductsRouter = Router();

merchantProductsRouter.use(requireMerchant);

// Reads are exempt from the subscription gate so a merchant whose subscription
// lapsed can still review what's in their catalog.
merchantProductsRouter.get("/", async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const result = await listProductsForMerchant({ prisma }, merchantId, req.query);
    ok(
      req,
      res,
      { products: result.products.map(productToDto) },
      {
        page: result.page,
        page_size: result.pageSize,
        total: result.total,
        total_pages: Math.max(1, Math.ceil(result.total / result.pageSize)),
      },
    );
  } catch (err) {
    next(err);
  }
});

merchantProductsRouter.get("/:id", async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const id = req.params.id;
    if (!id) throw new AppError("VALIDATION_001");
    const product = await getProductForMerchant({ prisma }, merchantId, id);
    ok(req, res, { product: productToDto(product) });
  } catch (err) {
    next(err);
  }
});

// Mutations gated by active subscription.
merchantProductsRouter.post("/", requireActiveSubscription, async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const parsed = ProductCreateSchema.parse(req.body);
    const product = await createProductForMerchant({ prisma }, merchantId, parsed);
    ok(req, res, { product: productToDto(product) }, undefined, 201);
  } catch (err) {
    next(err);
  }
});

merchantProductsRouter.patch("/:id", requireActiveSubscription, async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const id = req.params.id;
    if (!id) throw new AppError("VALIDATION_001");
    const parsed = ProductUpdateSchema.parse(req.body);
    const product = await updateProductForMerchant({ prisma }, merchantId, id, parsed);
    ok(req, res, { product: productToDto(product) });
  } catch (err) {
    next(err);
  }
});

merchantProductsRouter.delete("/:id", requireActiveSubscription, async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const id = req.params.id;
    if (!id) throw new AppError("VALIDATION_001");
    await softDeleteProductForMerchant({ prisma }, merchantId, id);
    ok(req, res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

// Image upload — multer streams to disk (max 5 files, 5MB each), then we
// magic-byte sniff and finalize. Subscription-gated like other mutations.
merchantProductsRouter.post(
  "/:id/images",
  requireActiveSubscription,
  productImagesUploader.array("images", 5),
  async (req, res, next) => {
    try {
      const merchantId = req.auth?.data?.merchant_id;
      if (!merchantId) throw new AppError("AUTH_004");
      const id = req.params.id;
      if (!id) throw new AppError("VALIDATION_001");

      // Confirm ownership before keeping the files. If the product doesn't
      // belong to this merchant, drop the uploaded blobs silently and 404.
      const owned = await prisma.product.findFirst({
        where: { id, merchantId, deletedAt: null },
        select: { id: true, images: true },
      });
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (!owned) {
        // Multer wrote files to <merchantId>/ already; cleanup is owner's
        // own dir so this is harmless even if abused.
        for (const f of files) {
          await Promise.resolve().then(() => import("node:fs/promises")).then((fs) => fs.unlink(f.path).catch(() => undefined));
        }
        throw new AppError("RESOURCE_001");
      }

      const finalized = await validateAndFinalizeImages(files);

      const newImages = [...owned.images, ...finalized.map((f) => f.url)].slice(0, 5);
      const updated = await prisma.product.update({
        where: { id: owned.id },
        data: { images: newImages },
      });
      ok(req, res, {
        product: productToDto(updated),
        uploaded: finalized.map((f) => f.url),
      });
    } catch (err) {
      next(err);
    }
  },
);
