"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { fetchStores, type CustomerStoreDto } from "@/lib/customer-api";
import { StoreCard } from "@/components/customer/StoreCard";
import { Input } from "@/components/ui/Input";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { InfiniteScrollSentinel } from "@/components/ui/InfiniteScrollSentinel";
import { ErrorState } from "@/components/ui/ErrorState";

export default function StoresPage() {
  return (
    <Suspense fallback={null}>
      <StoresPageInner />
    </Suspense>
  );
}

function StoresPageInner() {
  const search = useSearchParams();
  const [q, setQ] = useState<string>(search.get("q") ?? "");
  const [stores, setStores] = useState<CustomerStoreDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async (qq: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchStores({ limit: 24, ...(qq ? { q: qq } : {}) });
      setStores(res.stores);
      setCursor(res.meta.next_cursor);
      setHasMore(res.meta.has_more);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر التحميل");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchStores({ limit: 24, cursor, ...(q ? { q } : {}) });
      setStores((prev) => [...prev, ...res.stores]);
      setCursor(res.meta.next_cursor);
      setHasMore(res.meta.has_more);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, q]);

  useEffect(() => {
    void reload(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="mb-4 text-2xl font-bold text-ink-900">المتاجر</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void reload(q);
        }}
        className="mb-6 max-w-md"
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن متجر..." />
      </form>

      {loading ? (
        <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>
      ) : error ? (
        <ErrorState description={error} onRetry={() => void reload(q)} />
      ) : stores.length === 0 ? (
        <EmptyState title="لا توجد متاجر مطابقة" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stores.map((s) => (
              <StoreCard key={s.id} store={s} />
            ))}
          </div>
          <InfiniteScrollSentinel hasMore={hasMore} onLoadMore={loadMore} loading={loadingMore} />
        </>
      )}
    </div>
  );
}
