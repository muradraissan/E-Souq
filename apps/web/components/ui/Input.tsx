"use client";
import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  startSlot?: ReactNode;
  endSlot?: ReactNode;
}

const baseClasses =
  "w-full h-11 rounded-lg border bg-white text-ink-900 placeholder:text-ink-400 " +
  "focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 " +
  "disabled:bg-ink-50 disabled:text-ink-400 transition-colors";

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, startSlot, endSlot, className, ...rest },
  ref,
) {
  // With slots, we wrap the input in a container; without slots we render the input directly.
  if (!startSlot && !endSlot) {
    return (
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          baseClasses,
          "ps-3 pe-3",
          invalid ? "border-error-500" : "border-ink-200",
          className,
        )}
        {...rest}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex items-stretch rounded-lg border bg-white focus-within:ring-2 focus-within:ring-brand-500 focus-within:border-brand-500 transition-colors",
        invalid ? "border-error-500" : "border-ink-200",
        rest.disabled && "bg-ink-50",
        className,
      )}
    >
      {startSlot ? (
        <span className="flex items-center ps-3 pe-2 text-ink-500 select-none">{startSlot}</span>
      ) : null}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          "flex-1 bg-transparent h-11 outline-none text-ink-900 placeholder:text-ink-400",
          startSlot ? "ps-1" : "ps-3",
          endSlot ? "pe-1" : "pe-3",
        )}
        {...rest}
      />
      {endSlot ? (
        <span className="flex items-center ps-2 pe-3 text-ink-500 select-none">{endSlot}</span>
      ) : null}
    </div>
  );
});
