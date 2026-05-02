import { Router } from "express";
import {
  SlugCheckQuerySchema,
  StoreCreateSchema,
  StoreUpdateSchema,
} from "@souq/shared";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { ok } from "../../lib/respond.js";
import { requireMerchant } from "../../middleware/auth.js";
import { requireActiveSubscription } from "../../middleware/requireActiveSubscription.js";
import {
  createStoreForMerchant,
  getStoreForMerchant,
  isSlugAvailable,
  storeToDto,
  updateStoreForMerchant,
} from "../../services/merchant/store.service.js";

export const merchantStoreRouter = Router();

// Every route in this router requires a verified merchant token.
merchantStoreRouter.use(requireMerchant);

// GET — exempt from subscription gate; merchant must always be able to inspect
// their own store, even with an expired subscription.
merchantStoreRouter.get("/", async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const store = await getStoreForMerchant({ prisma }, merchantId);
    if (!store) throw new AppError("RESOURCE_001");
    ok(req, res, { store: storeToDto(store) });
  } catch (err) {
    next(err);
  }
});

// Slug availability — merchant onboarding may run this before a subscription
// exists, so it stays exempt from the gate. Requires a verified merchant token
// to keep the slug enumeration surface authenticated.
merchantStoreRouter.get("/slug-check", async (req, res, next) => {
  try {
    const parsed = SlugCheckQuerySchema.parse(req.query);
    const merchantId = req.auth?.data?.merchant_id;
    const available = await isSlugAvailable({ prisma }, parsed.slug, merchantId);
    ok(req, res, { slug: parsed.slug, available });
  } catch (err) {
    next(err);
  }
});

// Mutations require an active subscription.
merchantStoreRouter.post("/", requireActiveSubscription, async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const parsed = StoreCreateSchema.parse(req.body);
    const store = await createStoreForMerchant({ prisma }, merchantId, parsed);
    ok(req, res, { store: storeToDto(store) }, undefined, 201);
  } catch (err) {
    next(err);
  }
});

merchantStoreRouter.patch("/", requireActiveSubscription, async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const parsed = StoreUpdateSchema.parse(req.body);
    const store = await updateStoreForMerchant({ prisma }, merchantId, parsed);
    ok(req, res, { store: storeToDto(store) });
  } catch (err) {
    next(err);
  }
});
