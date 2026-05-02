"use client";
import { useEffect, useRef } from "react";
import { LoadingSpinner } from "./LoadingSpinner";

export interface InfiniteScrollSentinelProps {
  onLoadMore: () => void;
  hasMore: boolean;
  loading?: boolean;
  rootMargin?: string;
}

/**
 * Place at the bottom of a cursor-paginated list. Triggers `onLoadMore`
 * the first time it scrolls into view; will not re-fire while loading.
 */
export function InfiniteScrollSentinel({
  onLoadMore,
  hasMore,
  loading,
  rootMargin = "200px",
}: InfiniteScrollSentinelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    if (!hasMore || loading) return;
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            onLoadMoreRef.current();
            break;
          }
        }
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, rootMargin]);

  if (!hasMore && !loading) return null;
  return (
    <div ref={ref} className="flex justify-center py-6">
      {loading ? <LoadingSpinner /> : <span className="h-6" aria-hidden />}
    </div>
  );
}
