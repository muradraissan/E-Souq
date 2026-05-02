"use client";
import { forwardRef, type InputHTMLAttributes } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: React.ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, className, ...rest },
  ref,
) {
  return (
    <label
      className={cn(
        "inline-flex items-center gap-2 cursor-pointer select-none",
        rest.disabled && "cursor-not-allowed opacity-60",
        className,
      )}
    >
      <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center">
        <input
          ref={ref}
          type="checkbox"
          className="peer absolute inset-0 m-0 h-full w-full cursor-inherit opacity-0"
          {...rest}
        />
        <span
          aria-hidden
          className={cn(
            "pointer-events-none h-5 w-5 rounded border border-ink-300 bg-white",
            "peer-checked:border-brand-600 peer-checked:bg-brand-600",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-1",
            "transition-colors",
          )}
        />
        <Check
          aria-hidden
          className="pointer-events-none absolute h-3.5 w-3.5 text-white opacity-0 peer-checked:opacity-100"
        />
      </span>
      {label ? <span className="text-sm text-ink-800">{label}</span> : null}
    </label>
  );
});
