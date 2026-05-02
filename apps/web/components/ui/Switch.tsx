"use client";
import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label?: React.ReactNode;
}

export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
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
      <span className="relative inline-flex h-6 w-11 shrink-0">
        <input
          ref={ref}
          type="checkbox"
          role="switch"
          className="peer absolute inset-0 m-0 h-full w-full cursor-inherit opacity-0"
          {...rest}
        />
        <span
          aria-hidden
          className={cn(
            "pointer-events-none h-6 w-11 rounded-full bg-ink-300 transition-colors",
            "peer-checked:bg-brand-600",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-1",
          )}
        />
        <span
          aria-hidden
          className={cn(
            // Off: knob at inline-start. On: slides to inline-end.
            // `start-0.5` flips automatically under dir="rtl"; `translate-x` does not, so
            // we override with the rtl: variant to move the knob the other way.
            "pointer-events-none absolute top-0.5 start-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
            "peer-checked:translate-x-5 rtl:peer-checked:-translate-x-5",
          )}
        />
      </span>
      {label ? <span className="text-sm text-ink-800">{label}</span> : null}
    </label>
  );
});
