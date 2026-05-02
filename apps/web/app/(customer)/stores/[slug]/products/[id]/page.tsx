"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  fetchProductById,
  fetchStoreBySlug,
  type CustomerProductDto,
  type CustomerStoreDto,
  CustomerApiError,
} from "@/lib/customer-api";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { ErrorState } from "@/components/ui/ErrorState";
import { useToast } from "@/components/ui/Toast";
import { useCart } from "@/hooks/useCart";
import { PriceTag } from "@/components/customer/PriceTag";
import { StockIndicator } from "@/components/customer/StockIndicator";
import { QuantityStepper } from "@/components/customer/QuantityStepper";

export default function ProductDetailPage({ params }: { params: { slug: string; id: string } }) {
  const { slug, id } = params;
  const [store, setStore] = useState<CustomerStoreDto | null>(null);
  const [product, setProduct] = useState<CustomerProductDto | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [adding, setAdding] = useState(false);
  const { addItem } = useCart();
  const { push } = useToast();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [p, s] = await Promise.all([fetchProductById(id), fetchStoreBySlug(slug)]);
        if (!cancelled) {
          setProduct(p.data.product);
          setStore(s.data.store);
        }
      } catch (e) {
        if (cancelled) return;
        if (e instanceof CustomerApiError && e.code === "RESOURCE_001") setNotFound(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, id]);

  if (loading) return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;
  if (notFound || !product || !store) return (
    <div className="mx-auto max-w-3xl px-4 py-20">
      <ErrorState title="المنتج غير موجود" description="ربما تم سحبه من الكاتالوج أو المتجر غير متاح." />
    </div>
  );

  const outOfStock = product.stock <= 0;
  const onAdd = async () => {
    setAdding(true);
    try {
      await addItem(product.id, qty);
      push({ variant: "success", title: "تمت الإضافة للسلة" });
    } catch (e) {
      push({ variant: "error", title: e instanceof Error ? e.message : "تعذر الإضافة" });
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <nav className="mb-4 flex items-center gap-1 text-sm text-ink-500">
        <Link href="/stores" className="hover:text-ink-800">المتاجر</Link>
        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
        <Link href={`/stores/${store.slug}`} className="hover:text-ink-800">{store.name}</Link>
        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
        <span className="text-ink-700 truncate">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <div>
          <div className="aspect-square w-full overflow-hidden rounded-xl bg-ink-100">
            {product.images[activeImage] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={product.images[activeImage]} alt={product.name} className="h-full w-full object-cover" />
            ) : null}
          </div>
          {product.images.length > 1 ? (
            <div className="mt-3 grid grid-cols-5 gap-2">
              {product.images.map((src, i) => (
                <button
                  key={src + i}
                  type="button"
                  onClick={() => setActiveImage(i)}
                  className={`aspect-square overflow-hidden rounded-lg border ${i === activeImage ? "border-brand-500" : "border-ink-200"}`}
                  aria-label={`صورة ${i + 1}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <h1 className="text-2xl font-bold text-ink-900">{product.name}</h1>
          <PriceTag price={product.price} compareAt={product.compare_at_price} size="lg" />
          <StockIndicator stock={product.stock} />
          {product.description ? (
            <p className="whitespace-pre-line text-ink-700">{product.description}</p>
          ) : null}

          {!outOfStock ? (
            <div className="flex items-center gap-3">
              <span className="text-sm text-ink-700">الكمية</span>
              <QuantityStepper value={qty} onChange={setQty} max={Math.min(product.stock, 50)} />
            </div>
          ) : null}

          <Button onClick={onAdd} disabled={outOfStock} loading={adding} size="lg" fullWidth>
            {outOfStock ? "نفذت الكمية" : "أضف للسلة"}
          </Button>
        </div>
      </div>
    </div>
  );
}
