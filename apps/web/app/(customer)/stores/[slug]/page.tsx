"use client";
import { useCallback, useEffect, useState } from "react";
import {
  fetchStoreBySlug,
  fetchStoreProducts,
  fetchCategories,
  type CategoryDto,
  type CustomerProductDto,
  type CustomerStoreDto,
  CustomerApiError,
} from "@/lib/customer-api";
import { ProductCard } from "@/components/customer/ProductCard";
import { ProductGrid } from "@/components/customer/ProductGrid";
import { CategoryChip } from "@/components/customer/CategoryChip";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { InfiniteScrollSentinel } from "@/components/ui/InfiniteScrollSentinel";

export default function StoreDetailPage({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const [store, setStore] = useState<CustomerStoreDto | null>(null);
  const [notVisible, setNotVisible] = useState(false);
  const [products, setProducts] = useState<CustomerProductDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadProducts = useCallback(async (categoryId: string | null) => {
    setLoading(true);
    try {
      const res = await fetchStoreProducts(slug, {
        limit: 24,
        ...(categoryId ? { category_id: categoryId } : {}),
      });
      setProducts(res.products);
      setCursor(res.meta.next_cursor);
      setHasMore(res.meta.has_more);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [s, c] = await Promise.all([fetchStoreBySlug(slug), fetchCategories()]);
        if (cancelled) return;
        setStore(s.data.store);
        setCategories(c.data.categories);
        await loadProducts(null);
      } catch (e) {
        if (cancelled) return;
        if (e instanceof CustomerApiError && e.code === "RESOURCE_001") {
          setNotVisible(true);
          setLoading(false);
        } else {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, loadProducts]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchStoreProducts(slug, {
        limit: 24,
        cursor,
        ...(activeCategory ? { category_id: activeCategory } : {}),
      });
      setProducts((prev) => [...prev, ...res.products]);
      setCursor(res.meta.next_cursor);
      setHasMore(res.meta.has_more);
    } finally {
      setLoadingMore(false);
    }
  }, [slug, cursor, loadingMore, activeCategory]);

  if (notVisible) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="متجر غير متاح حالياً"
          description="ربما تم إيقاف المتجر مؤقتاً أو لم يجدد اشتراكه. حاول لاحقاً."
        />
      </div>
    );
  }

  if (loading && !store) {
    return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;
  }

  return (
    <div>
      <div className="relative h-40 w-full overflow-hidden bg-ink-100 md:h-56">
        {store?.banner_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={store.banner_url} alt="" className="h-full w-full object-cover" />
        ) : null}
      </div>
      <div className="mx-auto max-w-7xl px-4">
        <div className="-mt-12 flex flex-col items-start gap-3 md:flex-row md:items-end">
          <div className="h-24 w-24 overflow-hidden rounded-2xl border-4 border-white bg-white shadow-md">
            {store?.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={store.logo_url} alt="" className="h-full w-full object-cover" />
            ) : null}
          </div>
          <div className="md:pb-2">
            <h1 className="text-2xl font-bold text-ink-900">{store?.name}</h1>
            {store?.description ? (
              <p className="text-sm text-ink-600">{store.description}</p>
            ) : null}
          </div>
        </div>

        {categories.length > 0 ? (
          <div className="mt-6 flex flex-wrap gap-2">
            <CategoryChip
              label="الكل"
              active={activeCategory === null}
              onClick={() => {
                setActiveCategory(null);
                void loadProducts(null);
              }}
            />
            {categories.map((c) => (
              <CategoryChip
                key={c.id}
                label={c.name}
                active={activeCategory === c.id}
                onClick={() => {
                  setActiveCategory(c.id);
                  void loadProducts(c.id);
                }}
              />
            ))}
          </div>
        ) : null}

        <div className="mt-6 mb-12">
          {loading ? (
            <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>
          ) : products.length === 0 ? (
            <EmptyState title="لا توجد منتجات في هذه الفئة" />
          ) : (
            <>
              <ProductGrid>
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} storeSlug={slug} />
                ))}
              </ProductGrid>
              <InfiniteScrollSentinel hasMore={hasMore} onLoadMore={loadMore} loading={loadingMore} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
