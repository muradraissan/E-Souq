"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  fetchCategories,
  fetchProducts,
  type CategoryDto,
  type CustomerProductDto,
} from "@/lib/customer-api";
import { ProductCard } from "@/components/customer/ProductCard";
import { ProductGrid } from "@/components/customer/ProductGrid";
import { CategoryChip } from "@/components/customer/CategoryChip";
import { Input } from "@/components/ui/Input";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { InfiniteScrollSentinel } from "@/components/ui/InfiniteScrollSentinel";

export default function ProductsPage() {
  return (
    <Suspense fallback={null}>
      <ProductsPageInner />
    </Suspense>
  );
}

function ProductsPageInner() {
  const search = useSearchParams();
  const [q, setQ] = useState(search.get("q") ?? "");
  const [categoryId, setCategoryId] = useState<string | null>(search.get("category_id"));
  const [products, setProducts] = useState<CustomerProductDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    void fetchCategories().then((res) => setCategories(res.data.categories)).catch(() => undefined);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchProducts({
        limit: 24,
        ...(q ? { q } : {}),
        ...(categoryId ? { category_id: categoryId } : {}),
      });
      setProducts(res.products);
      setCursor(res.meta.next_cursor);
      setHasMore(res.meta.has_more);
    } finally {
      setLoading(false);
    }
  }, [q, categoryId]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchProducts({
        limit: 24,
        cursor,
        ...(q ? { q } : {}),
        ...(categoryId ? { category_id: categoryId } : {}),
      });
      setProducts((prev) => [...prev, ...res.products]);
      setCursor(res.meta.next_cursor);
      setHasMore(res.meta.has_more);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, q, categoryId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="mb-4 text-2xl font-bold text-ink-900">المنتجات</h1>

      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void reload();
          }}
          className="flex-1 max-w-md"
        >
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن منتج..." />
        </form>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <CategoryChip
          label="الكل"
          active={categoryId === null}
          onClick={() => setCategoryId(null)}
        />
        {categories.map((c) => (
          <CategoryChip
            key={c.id}
            label={c.name}
            active={categoryId === c.id}
            onClick={() => setCategoryId(c.id)}
          />
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>
      ) : products.length === 0 ? (
        <EmptyState title="لا توجد منتجات مطابقة" description="جرّب كلمات بحث أخرى أو أزل الفلاتر." />
      ) : (
        <>
          <ProductGrid>
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </ProductGrid>
          <InfiniteScrollSentinel hasMore={hasMore} onLoadMore={loadMore} loading={loadingMore} />
        </>
      )}
    </div>
  );
}
