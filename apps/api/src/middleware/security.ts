import cors from "cors";
import helmet from "helmet";
import express, { type Express, type Request } from "express";
import cookieParser from "cookie-parser";
import { env } from "../config/env.js";

declare module "express-serve-static-core" {
  interface Request {
    rawBody?: string;
  }
}

export function applySecurity(app: Express): void {
  app.use(helmet());
  app.use(
    cors({
      origin: [env.WEB_ORIGIN],
      credentials: true,
      allowedHeaders: ["Authorization", "Content-Type", "X-Session-Id", "Idempotency-Key"],
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    }),
  );
  // Capture the raw JSON body during parsing so webhook routes can verify
  // HMAC signatures over the original bytes. Modifying req.body for HMAC
  // verification would change a single byte (e.g. key reordering) and
  // invalidate signatures — that's why we keep the raw side-channel.
  app.use(
    express.json({
      limit: "1mb",
      verify: (req: Request, _res, buf: Buffer) => {
        if (buf && buf.length > 0) req.rawBody = buf.toString("utf8");
      },
    }),
  );
  // The mock gateway HTML completion form posts URL-encoded; webhooks are
  // JSON. Both go through the global parser stack here.
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.use(cookieParser());
}
