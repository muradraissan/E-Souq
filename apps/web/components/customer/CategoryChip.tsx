"use client";
import { cn } from "@/lib/cn";

export function CategoryChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center rounded-full border px-3 text-sm transition-colors",
        active
          ? "border-brand-600 bg-brand-50 text-brand-800 font-medium"
          : "border-ink-200 bg-white text-ink-700 hover:bg-ink-50",
      )}
    >
      {label}
    </button>
  );
}
