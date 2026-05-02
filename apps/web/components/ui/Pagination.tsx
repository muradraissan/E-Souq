"use client";
import { ChevronRight, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/cn";

export interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  className?: string;
}

/**
 * Page-based pagination control. Visual flow respects RTL: in RTL the
 * "previous" arrow points right (logical chevron-end) and "next" points left.
 * We use ChevronRight for "previous" and ChevronLeft for "next" — the icons
 * are wrapped with logical CSS so they read correctly in both directions.
 */
export function Pagination({ page, pageCount, onPageChange, className }: PaginationProps) {
  if (pageCount <= 1) return null;

  const items = buildPageList(page, pageCount);

  return (
    <nav className={cn("flex items-center gap-1", className)} aria-label="ترقيم الصفحات">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className={cn(
          "inline-flex h-9 items-center gap-1 px-2 rounded-md text-sm",
          "text-ink-700 hover:bg-ink-100 disabled:opacity-50 disabled:cursor-not-allowed",
        )}
        aria-label="الصفحة السابقة"
      >
        {/* In RTL, previous = visual right; in LTR, previous = visual left.
            We render two icons and hide one per direction. */}
        <ChevronRight className="h-4 w-4 rtl:inline ltr:hidden" aria-hidden />
        <ChevronLeft className="h-4 w-4 ltr:inline rtl:hidden" aria-hidden />
      </button>
      {items.map((item, idx) =>
        item === "…" ? (
          <span key={`ellipsis-${idx}`} className="px-2 text-ink-500" aria-hidden>
            …
          </span>
        ) : (
          <button
            key={item}
            type="button"
            onClick={() => onPageChange(item)}
            aria-current={item === page ? "page" : undefined}
            className={cn(
              "inline-flex h-9 min-w-[2.25rem] items-center justify-center rounded-md text-sm",
              item === page
                ? "bg-brand-600 text-white"
                : "text-ink-700 hover:bg-ink-100",
            )}
          >
            {item}
          </button>
        ),
      )}
      <button
        type="button"
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
        className={cn(
          "inline-flex h-9 items-center gap-1 px-2 rounded-md text-sm",
          "text-ink-700 hover:bg-ink-100 disabled:opacity-50 disabled:cursor-not-allowed",
        )}
        aria-label="الصفحة التالية"
      >
        <ChevronLeft className="h-4 w-4 rtl:inline ltr:hidden" aria-hidden />
        <ChevronRight className="h-4 w-4 ltr:inline rtl:hidden" aria-hidden />
      </button>
    </nav>
  );
}

function buildPageList(current: number, total: number): Array<number | "…"> {
  const out: Array<number | "…"> = [];
  const window = 1;
  for (let i = 1; i <= total; i++) {
    if (i === 1 || i === total || (i >= current - window && i <= current + window)) {
      out.push(i);
    } else if (out[out.length - 1] !== "…") {
      out.push("…");
    }
  }
  return out;
}
