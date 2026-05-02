"use client";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { useMemo } from "react";
import { useCart } from "@/hooks/useCart";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { QuantityStepper } from "@/components/customer/QuantityStepper";
import { PriceTag } from "@/components/customer/PriceTag";
import { formatIQD } from "@/lib/format";

export default function CartPage() {
  const { items, loading, subtotal, updateQty, removeItem } = useCart();

  // Group by store_id so the cart visually mirrors what the checkout will
  // split into N orders.
  const byStore = useMemo(() => {
    const groups = new Map<string, typeof items>();
    for (const item of items) {
      const list = groups.get(item.product.store_id) ?? [];
      list.push(item);
      groups.set(item.product.store_id, list);
    }
    return Array.from(groups.entries());
  }, [items]);

  if (loading) return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="سلتك فارغة"
          description="ابدأ التسوّق من المتاجر المتاحة وأضف منتجاتك المفضلة هنا."
          action={<Link href="/stores" className="contents"><Button>تصفح المتاجر</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold text-ink-900">سلة التسوق</h1>
        {byStore.map(([storeId, storeItems]) => {
          const storeSubtotal = storeItems.reduce((sum, it) => sum + it.live_price * it.quantity, 0);
          return (
            <section key={storeId} className="rounded-xl border border-ink-100 bg-white">
              <header className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
                <span className="text-sm font-semibold text-ink-700">منتجات من متجر</span>
                <span className="text-sm font-semibold text-ink-900">{formatIQD(storeSubtotal)}</span>
              </header>
              <ul className="divide-y divide-ink-100">
                {storeItems.map((it) => (
                  <li key={it.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-ink-100">
                      {it.product.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={it.product.images[0]} alt="" className="h-full w-full object-cover" />
                      ) : null}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-ink-900 line-clamp-1">{it.product.name}</div>
                      <PriceTag price={it.live_price} size="sm" />
                      {it.price_changed ? (
                        <div className="mt-1 text-xs text-warning-700">
                          تغير السعر — السعر السابق {formatIQD(it.price_at_add)}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-3">
                      <QuantityStepper
                        value={it.quantity}
                        onChange={(q) => void updateQty(it.id, q)}
                        max={Math.min(it.product.stock, 50)}
                      />
                      <button
                        type="button"
                        onClick={() => void removeItem(it.id)}
                        aria-label="حذف"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-500 hover:bg-error-50 hover:text-error-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <div className="rounded-xl border border-ink-100 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold text-ink-900">ملخص الطلب</h2>
          <div className="flex justify-between text-sm">
            <span className="text-ink-600">المجموع الفرعي</span>
            <span className="font-medium text-ink-900">{formatIQD(subtotal)}</span>
          </div>
          <div className="mt-1 flex justify-between text-sm">
            <span className="text-ink-600">الشحن</span>
            <span className="text-ink-500">يُحسب عند الإتمام</span>
          </div>
          <Link href="/checkout" className="contents">
            <Button fullWidth className="mt-4" size="lg">متابعة الطلب</Button>
          </Link>
        </div>
      </aside>
    </div>
  );
}
