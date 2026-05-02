// Multer + magic-byte image upload helper for product images.
//
// Flow:
//   1. multer streams each file to disk under uploads/products/<merchantId>/<ulid>.bin
//      (disk, not memory, so the process can't be OOM'd by a large upload).
//   2. After multer finishes, the route handler calls validateAndFinalizeImages,
//      which sniffs the first 16 bytes of each file, rejects on bad magic,
//      and renames accepted files to <ulid>.<ext> matching the *detected*
//      MIME type (we never trust the client extension or Content-Type).
//   3. validateAndFinalizeImages returns absolute URLs for accepted files
//      and unlinks anything rejected so a partial-batch never lingers on disk.

import path from "node:path";
import { mkdir, open, rename, unlink } from "node:fs/promises";
import multer from "multer";
import type { Request } from "express";
import { ulid } from "ulid";
import { env } from "../config/env.js";
import { AppError } from "./errors.js";
import {
  ACCEPTED_IMAGE_MIMES,
  detectImageMime,
  MIME_TO_EXT,
} from "./image-magic.js";

export const UPLOAD_ROOT_ABS = path.resolve(process.cwd(), env.UPLOAD_ROOT);
export const PRODUCTS_DIR = path.join(UPLOAD_ROOT_ABS, "products");

export const PRODUCT_IMAGE_LIMITS = {
  MAX_FILE_BYTES: 5 * 1024 * 1024, // 5 MB
  MAX_FILES_PER_REQUEST: 5,
};

/** Multer instance configured for product image uploads. */
export const productImagesUploader = multer({
  storage: multer.diskStorage({
    destination: async (req, _file, cb) => {
      const merchantId = (req as Request).auth?.data?.merchant_id;
      if (!merchantId) {
        cb(new AppError("AUTH_004"), "");
        return;
      }
      const dir = path.join(PRODUCTS_DIR, merchantId);
      try {
        await mkdir(dir, { recursive: true });
        cb(null, dir);
      } catch (err) {
        cb(err as Error, "");
      }
    },
    filename: (_req, _file, cb) => {
      // Suffix is .bin until we sniff and rename. Filename is fully random;
      // never derived from the user-supplied name (path-traversal + collisions).
      cb(null, `${ulid()}.bin`);
    },
  }),
  limits: {
    fileSize: PRODUCT_IMAGE_LIMITS.MAX_FILE_BYTES,
    files: PRODUCT_IMAGE_LIMITS.MAX_FILES_PER_REQUEST,
    fields: 0,
  },
  fileFilter: (_req, file, cb) => {
    // Cheap pre-filter on the (untrusted) declared MIME so we don't even write
    // obvious junk to disk. The real check is magic-byte sniffing post-write.
    if ((ACCEPTED_IMAGE_MIMES as ReadonlyArray<string>).includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(null, false);
    }
  },
});

async function sniffFirstBytes(absPath: string, len: number): Promise<Uint8Array> {
  const fh = await open(absPath, "r");
  try {
    const buf = Buffer.alloc(len);
    const { bytesRead } = await fh.read(buf, 0, len, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

export interface FinalizedImage {
  /** Absolute URL clients store + display. */
  url: string;
  /** Relative path under UPLOAD_ROOT_ABS. */
  relativePath: string;
  /** Detected MIME from magic bytes (not declared). */
  mime: "image/jpeg" | "image/png" | "image/webp";
}

/**
 * Validate and finalize multer-uploaded files. Throws AppError("VALIDATION_001")
 * with details if any file fails magic-byte detection. Cleans up *every* file
 * in the batch on rejection so the disk doesn't accumulate orphans.
 */
export async function validateAndFinalizeImages(
  files: Express.Multer.File[],
): Promise<FinalizedImage[]> {
  if (files.length === 0) {
    throw new AppError("VALIDATION_001", undefined, { files: "no files uploaded" });
  }

  const results: FinalizedImage[] = [];
  const rejected: { filename: string; reason: string }[] = [];

  for (const file of files) {
    let mime: ReturnType<typeof detectImageMime> = null;
    try {
      const head = await sniffFirstBytes(file.path, 16);
      mime = detectImageMime(head);
    } catch {
      mime = null;
    }
    if (!mime) {
      rejected.push({ filename: file.originalname, reason: "نوع الملف غير مدعوم" });
      continue;
    }
    const ext = MIME_TO_EXT[mime];
    const finalAbs = file.path.replace(/\.bin$/u, `.${ext}`);
    await rename(file.path, finalAbs);
    const relativePath = path.relative(UPLOAD_ROOT_ABS, finalAbs);
    results.push({
      url: `${env.API_PUBLIC_URL}/uploads/${relativePath.replace(/\\/gu, "/")}`,
      relativePath,
      mime,
    });
  }

  if (rejected.length > 0) {
    // Atomic batch: nuke everything we just wrote on partial failure.
    await Promise.all(
      results
        .map((r) => path.join(UPLOAD_ROOT_ABS, r.relativePath))
        .concat(files.filter((f) => !results.some((r) => f.path.endsWith(path.basename(r.relativePath)))).map((f) => f.path))
        .map((p) => unlink(p).catch(() => undefined)),
    );
    throw new AppError("VALIDATION_001", undefined, { rejected });
  }

  return results;
}

/** Best-effort filesystem cleanup; never throws. Used when DB persist fails post-upload. */
export async function cleanupImages(absPaths: string[]): Promise<void> {
  await Promise.all(absPaths.map((p) => unlink(p).catch(() => undefined)));
}
