"use client";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type InputHTMLAttributes,
} from "react";
import { isCanonicalIraqiPhone, normalizeIraqiPhone } from "@/lib/phone";
import { cn } from "@/lib/cn";

export interface PhoneInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "size"> {
  /** Canonical-form value, e.g. "+9647XXXXXXXXX" or "" */
  value: string;
  /** Receives the canonical phone (or the raw text if not yet valid). */
  onChange: (value: string) => void;
  invalid?: boolean;
}

/**
 * Iraqi phone input. Displays the raw user-entered value while typing;
 * normalizes to +9647XXXXXXXXX on blur and emits the canonical form upward.
 *
 * The "+964" prefix is shown as a visual indicator. The user may type any
 * accepted format (07X..., 7X..., +964..., 00964...) and we'll canonicalize.
 */
export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(function PhoneInput(
  { value, onChange, invalid, className, onBlur, ...rest },
  ref,
) {
  const innerRef = useRef<HTMLInputElement | null>(null);
  useImperativeHandle(ref, () => innerRef.current as HTMLInputElement);

  // Local string mirrors what the user typed; on blur, replaced with canonical.
  const [text, setText] = useState<string>(value);

  // Reflect external value changes (e.g. form reset) back into local state,
  // but only when the input isn't focused so we don't fight active typing.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (document.activeElement === innerRef.current) return;
    if (value !== text && (value === "" || isCanonicalIraqiPhone(value))) {
      setText(value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value;
      setText(next);
      // Optimistically push the normalized form if it's already valid; otherwise
      // pass the raw text so form-level validation can still see something.
      const canonical = normalizeIraqiPhone(next);
      onChange(canonical ?? next);
    },
    [onChange],
  );

  const handleBlur = useCallback(
    (e: React.FocusEvent<HTMLInputElement>) => {
      const canonical = normalizeIraqiPhone(text);
      if (canonical) {
        setText(canonical);
        onChange(canonical);
      }
      onBlur?.(e);
    },
    [text, onChange, onBlur],
  );

  return (
    <div
      className={cn(
        "flex items-stretch rounded-lg border bg-white focus-within:ring-2 focus-within:ring-brand-500 focus-within:border-brand-500 transition-colors",
        invalid ? "border-error-500" : "border-ink-200",
        rest.disabled && "bg-ink-50",
        className,
      )}
    >
      <span
        aria-hidden
        // Force LTR digits even inside RTL layout
        className="flex items-center ps-3 pe-2 text-ink-500 select-none"
        dir="ltr"
      >
        +964
      </span>
      <input
        ref={innerRef}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        dir="ltr"
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        aria-invalid={invalid || undefined}
        placeholder="7XX XXX XXXX"
        className="flex-1 bg-transparent h-11 outline-none text-ink-900 placeholder:text-ink-400 ps-1 pe-3 text-end"
        {...rest}
      />
    </div>
  );
});
