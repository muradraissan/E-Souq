// Append-only audit log helper. Every sensitive state change writes one row.
// Failures NEVER throw — we don't want a logging hiccup to abort a checkout
// or a payment confirmation. Instead they're logged via pino and swallowed.

import type { PrismaClient } from "@prisma/client";
import { logger } from "./logger.js";

export interface AuditEntry {
  action: string;
  actorUserId?: string | null;
  actorRole?: string | null;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeAuditLog(
  prisma: Pick<PrismaClient, "auditLog">,
  entry: AuditEntry,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: entry.action,
        actorUserId: entry.actorUserId ?? null,
        actorRole: entry.actorRole ?? null,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        metadata: (entry.metadata ?? {}) as never,
        ipAddress: entry.ipAddress ?? null,
        userAgent: entry.userAgent ?? null,
      },
    });
  } catch (err) {
    logger.error({ err, action: entry.action }, "audit log write failed");
  }
}
