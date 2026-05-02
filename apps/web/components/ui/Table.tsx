"use client";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface TableColumn<T> {
  key: string;
  header: ReactNode;
  /** Cell renderer. Receives the row. */
  cell: (row: T) => ReactNode;
  /** Mobile-only: shorter label used in card layouts. Defaults to `header`. */
  mobileLabel?: ReactNode;
  align?: "start" | "center" | "end";
  /** When true, the column is hidden in the mobile card view. */
  hideOnMobile?: boolean;
}

export interface TableProps<T> {
  columns: ReadonlyArray<TableColumn<T>>;
  rows: ReadonlyArray<T>;
  rowKey: (row: T) => string;
  emptyState?: ReactNode;
  className?: string;
}

/**
 * Responsive table:
 *  - md+ : real <table>
 *  - <md : stacked card per row, with column headers as inline labels
 */
export function Table<T>({ columns, rows, rowKey, emptyState, className }: TableProps<T>) {
  if (rows.length === 0 && emptyState) {
    return <div className={className}>{emptyState}</div>;
  }
  return (
    <>
      {/* Desktop / tablet */}
      <div className={cn("hidden md:block overflow-x-auto rounded-xl border border-ink-100 bg-white", className)}>
        <table className="w-full text-sm">
          <thead className="bg-ink-50">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    "py-3 px-3 font-semibold text-ink-700 whitespace-nowrap",
                    c.align === "center" && "text-center",
                    c.align === "end" && "text-end",
                    !c.align && "text-start",
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="border-t border-ink-100 hover:bg-ink-50/50"
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "py-3 px-3 text-ink-800 align-middle",
                      c.align === "center" && "text-center",
                      c.align === "end" && "text-end",
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className={cn("md:hidden flex flex-col gap-3", className)}>
        {rows.map((row) => (
          <div
            key={rowKey(row)}
            className="rounded-xl border border-ink-100 bg-white p-3 flex flex-col gap-2"
          >
            {columns
              .filter((c) => !c.hideOnMobile)
              .map((c) => (
                <div key={c.key} className="flex justify-between gap-3 text-sm">
                  <span className="text-ink-500">{c.mobileLabel ?? c.header}</span>
                  <span className="text-ink-900 text-end">{c.cell(row)}</span>
                </div>
              ))}
          </div>
        ))}
      </div>
    </>
  );
}
