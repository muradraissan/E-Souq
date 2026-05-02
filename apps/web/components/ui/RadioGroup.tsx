"use client";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface RadioOption<V extends string = string> {
  value: V;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps<V extends string = string> {
  name?: string;
  value: V | null;
  onChange: (value: V) => void;
  options: ReadonlyArray<RadioOption<V>>;
  className?: string;
  ariaLabel?: string;
}

export function RadioGroup<V extends string = string>({
  name,
  value,
  onChange,
  options,
  className,
  ariaLabel,
}: RadioGroupProps<V>) {
  const auto = useId();
  const groupName = name ?? `radio-${auto}`;
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("flex flex-col gap-2", className)}>
      {options.map((opt) => {
        const checked = value === opt.value;
        return (
          <label
            key={opt.value}
            className={cn(
              "flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors",
              checked ? "border-brand-500 bg-brand-50" : "border-ink-200 bg-white hover:bg-ink-50",
              opt.disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center mt-0.5">
              <input
                type="radio"
                name={groupName}
                value={opt.value}
                checked={checked}
                disabled={opt.disabled}
                onChange={() => onChange(opt.value)}
                className="peer absolute inset-0 m-0 h-full w-full cursor-inherit opacity-0"
              />
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none h-5 w-5 rounded-full border bg-white",
                  checked ? "border-brand-600" : "border-ink-300",
                  "peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-1",
                )}
              />
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute h-2.5 w-2.5 rounded-full bg-brand-600 transition-opacity",
                  checked ? "opacity-100" : "opacity-0",
                )}
              />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-ink-900">{opt.label}</span>
              {opt.hint ? <span className="text-xs text-ink-500">{opt.hint}</span> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}
