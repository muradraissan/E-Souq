// Verifies the visibility predicate composes correctly. The predicate is
// pure data — we don't need a DB to assert it requires:
//   - store.isActive, store.deletedAt IS NULL
//   - merchant.deletedAt IS NULL
//   - merchant.verificationStatus = 'verified'
//   - merchant.user.isActive
//   - subscription with status='active' AND expiresAt > now
//
// These five conditions, in concert, are why the seeded "expired" store
// (مطبخ الست أم محمد) cannot be returned to a customer through any catalog
// path.

import { describe, expect, it } from "vitest";
import { visibleProductWhere, visibleStoreWhere } from "../lib/visibility.js";

describe("visibleStoreWhere", () => {
  it("requires the store to be active and not soft-deleted", () => {
    const w = visibleStoreWhere();
    expect(w.isActive).toBe(true);
    expect(w.deletedAt).toBeNull();
  });

  it("requires merchant verification + active user + active subscription", () => {
    const w = visibleStoreWhere();
    expect(w.merchant).toBeDefined();
    const merchant = w.merchant as Record<string, unknown>;
    const is = merchant.is as Record<string, unknown>;
    expect(is.verificationStatus).toBe("verified");
    expect(is.deletedAt).toBeNull();
    const user = is.user as Record<string, unknown>;
    expect(user.isActive).toBe(true);
    const subs = is.subscriptions as Record<string, unknown>;
    const some = subs.some as Record<string, unknown>;
    expect(some.status).toBe("active");
    const expiresAt = some.expiresAt as Record<string, unknown>;
    expect(expiresAt.gt).toBeInstanceOf(Date);
  });
});

describe("visibleProductWhere", () => {
  it("requires the product to be active, not deleted, AND the store visible", () => {
    const w = visibleProductWhere();
    expect(w.isActive).toBe(true);
    expect(w.deletedAt).toBeNull();
    expect(w.store).toBeDefined();
  });
});
