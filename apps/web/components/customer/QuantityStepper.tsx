"use client";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";

export interface QuantityStepperProps {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  className?: string;
}

export function QuantityStepper({ value, onChange, min = 1, max = 999, disabled, className }: QuantityStepperProps) {
  const dec = () => onChange(Math.max(min, value - 1));
  const inc = () => onChange(Math.min(max, value + 1));

  return (
    <div className={cn("inline-flex items-center rounded-lg border border-ink-200 bg-white", className)}>
      <button
        type="button"
        onClick={dec}
        disabled={disabled || value <= min}
        aria-label="إنقاص"
        className="inline-flex h-9 w-9 items-center justify-center text-ink-700 hover:bg-ink-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-s-lg"
      >
        <Minus className="h-4 w-4" aria-hidden />
      </button>
      <input
        type="number"
        value={value}
        onChange={(e) => {
          const next = Number(e.target.value);
          if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, Math.floor(next))));
        }}
        disabled={disabled}
        min={min}
        max={max}
        className="h-9 w-12 border-x border-ink-200 bg-transparent text-center text-sm outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        dir="ltr"
      />
      <button
        type="button"
        onClick={inc}
        disabled={disabled || value >= max}
        aria-label="زيادة"
        className="inline-flex h-9 w-9 items-center justify-center text-ink-700 hover:bg-ink-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-e-lg"
      >
        <Plus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
