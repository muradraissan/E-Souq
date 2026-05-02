"use client";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface FormFieldProps {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  htmlFor?: string;
  className?: string;
  children: (ids: { inputId: string; describedById: string | undefined; errorId: string | undefined }) => ReactNode;
}

/**
 * Wraps a form control with label, hint, and error slots.
 * The render-prop receives the generated ids so the child input wires up
 * `id`, `aria-describedby`, and `aria-invalid` correctly.
 */
export function FormField({
  label,
  hint,
  error,
  required,
  htmlFor,
  className,
  children,
}: FormFieldProps) {
  const auto = useId();
  const inputId = htmlFor ?? `field-${auto}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? (
        <label htmlFor={inputId} className="text-sm font-medium text-ink-800">
          {label}
          {required ? <span aria-hidden className="ms-1 text-error-600">*</span> : null}
        </label>
      ) : null}
      {children({ inputId, describedById: describedBy, errorId })}
      {hint && !error ? (
        <p id={hintId} className="text-xs text-ink-500">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs text-error-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
