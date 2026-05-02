"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { onSubscriptionExpired } from "@/lib/api-client";

/**
 * Sits above the merchant portal content. Listens for SUBSCRIPTION_001 from
 * any API response — the api-client emits an event on every such error so
 * one expired-subscription request is enough to surface the banner.
 *
 * Read-only pages (GET /merchant/store, GET /merchant/products, ...) are
 * intentionally exempt on the backend; the banner only fires after a
 * mutation attempt. That matches the success criterion: lapsed merchants
 * can browse, but they see this prompt as soon as they try to change
 * anything.
 */
export function SubscriptionBanner() {
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    return onSubscriptionExpired(() => setExpired(true));
  }, []);

  if (!expired) return null;

  return (
    <div
      role="alert"
      className="border-b border-error-500/30 bg-error-50 text-error-800"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
        <AlertCircle className="h-5 w-5 shrink-0 text-error-600" aria-hidden />
        <div className="flex-1 text-sm">
          <strong className="font-semibold">اشتراكك منتهي</strong>
          <span className="ms-2 text-ink-700">
            جدد الاشتراك للاستمرار في إدارة متجرك ومنتجاتك.
          </span>
        </div>
        <Link
          href="/merchant/subscription"
          className="inline-flex h-9 items-center rounded-md bg-error-600 px-3 text-sm font-medium text-white hover:bg-error-700"
        >
          تجديد الاشتراك
        </Link>
      </div>
    </div>
  );
}
