import express, { type Express } from "express";
import { applySecurity } from "./middleware/security.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.js";
import { apiV1Router } from "./routes/index.js";
import { mockGatewayRouter } from "./routes/mock-gateway.js";
import { UPLOAD_ROOT_ABS } from "./lib/upload.js";
import { env } from "./config/env.js";

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(requestIdMiddleware);
  applySecurity(app);
  app.use("/", healthRouter);
  app.use("/api/v1", apiV1Router);
  // Mock payment gateway pages — non-prod ONLY. Production deploys never see
  // these mounted, so /mock-gateway/* will 404 via the global notFoundHandler.
  if (env.NODE_ENV !== "production") {
    app.use("/mock-gateway", mockGatewayRouter);
  }
  // Read-only static serving for product images (Stage 8 swaps to S3).
  // index:false + dotfiles:'deny' so the directory listing and any dotfile
  // (e.g. an accidental .env left in uploads) cannot be served.
  app.use(
    "/uploads",
    express.static(UPLOAD_ROOT_ABS, {
      index: false,
      dotfiles: "deny",
      maxAge: "1d",
      fallthrough: false,
    }),
  );
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
