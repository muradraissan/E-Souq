import { Router } from "express";
import { customerAuthRouter } from "./auth/customer.js";
import { merchantAuthRouter } from "./auth/merchant.js";
import { adminAuthRouter } from "./auth/admin.js";
import { refreshAuthRouter } from "./auth/refresh.js";
import { meAuthRouter } from "./auth/me.js";
import { merchantStoreRouter } from "./merchant/store.js";
import { merchantProductsRouter } from "./merchant/products.js";
import { merchantCategoriesRouter } from "./merchant/categories.js";
import { merchantSubscriptionRouter } from "./merchant/subscription.js";
import { customerCatalogRouter } from "./customer/catalog.js";
import { customerCartRouter } from "./customer/cart.js";
import { customerOrdersRouter } from "./customer/orders.js";
import { paymentCallbackRouter } from "./customer/payment-callback.js";
import { zaincashWebhookRouter } from "./webhooks/zaincash.js";
import { kicardWebhookRouter } from "./webhooks/kicard.js";

export const apiV1Router = Router();

apiV1Router.use("/auth/customer", customerAuthRouter);
apiV1Router.use("/auth/merchant", merchantAuthRouter);
apiV1Router.use("/auth/admin", adminAuthRouter);
apiV1Router.use("/auth", refreshAuthRouter);
apiV1Router.use("/auth", meAuthRouter);

apiV1Router.use("/merchant/store", merchantStoreRouter);
apiV1Router.use("/merchant/products", merchantProductsRouter);
apiV1Router.use("/merchant/categories", merchantCategoriesRouter);
apiV1Router.use("/merchant/subscription", merchantSubscriptionRouter);

// Customer storefront routes — most are public (no JWT required); cart and
// orders read/write soft-auth via either a customer JWT or X-Session-Id.
apiV1Router.use("/", customerCatalogRouter);
apiV1Router.use("/cart", customerCartRouter);
apiV1Router.use("/orders", customerOrdersRouter);

// Payment gateway redirect target + status polling (customer-facing).
apiV1Router.use("/payments", paymentCallbackRouter);

// Server-to-server webhooks. Always 200 even on signature failure.
apiV1Router.use("/webhooks/zaincash", zaincashWebhookRouter);
apiV1Router.use("/webhooks/kicard", kicardWebhookRouter);
