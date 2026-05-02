"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { cn } from "@/lib/cn";

export interface OTPInputProps {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  invalid?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
}

/**
 * Six-digit OTP input. Renders N separate boxes that auto-advance and
 * accept paste. The visual flow runs left→right (digits are intrinsically LTR
 * even on RTL pages), but the *focus* order matches the visual order.
 */
export function OTPInput({
  length = 6,
  value,
  onChange,
  onComplete,
  invalid,
  autoFocus,
  disabled,
}: OTPInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const [focusIndex, setFocusIndex] = useState<number>(0);

  // Pad/truncate value to exactly `length` digits for rendering
  const digits = useMemo(() => {
    const padded = (value || "").slice(0, length).split("");
    while (padded.length < length) padded.push("");
    return padded;
  }, [value, length]);

  useEffect(() => {
    if (autoFocus && refs.current[0]) refs.current[0].focus();
  }, [autoFocus]);

  const setDigit = useCallback(
    (idx: number, ch: string) => {
      const cleanCh = ch.replace(/\D/gu, "").slice(0, 1);
      const next = [...digits];
      next[idx] = cleanCh;
      const joined = next.join("");
      onChange(joined);
      if (joined.length === length && !joined.includes("")) {
        onComplete?.(joined);
      }
      if (cleanCh && idx < length - 1) {
        const target = refs.current[idx + 1];
        if (target) {
          target.focus();
          target.select();
        }
      }
    },
    [digits, length, onChange, onComplete],
  );

  const onKeyDown = useCallback(
    (idx: number, e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Backspace") {
        if (digits[idx]) {
          setDigit(idx, "");
        } else if (idx > 0) {
          const prev = refs.current[idx - 1];
          if (prev) prev.focus();
        }
        e.preventDefault();
        return;
      }
      if (e.key === "ArrowLeft") {
        // Visual left = previous digit (LTR cells)
        if (idx > 0) refs.current[idx - 1]?.focus();
        e.preventDefault();
        return;
      }
      if (e.key === "ArrowRight") {
        if (idx < length - 1) refs.current[idx + 1]?.focus();
        e.preventDefault();
        return;
      }
    },
    [digits, length, setDigit],
  );

  const onPaste = useCallback(
    (idx: number, e: ClipboardEvent<HTMLInputElement>) => {
      const text = e.clipboardData.getData("text").replace(/\D/gu, "");
      if (!text) return;
      e.preventDefault();
      const slice = text.slice(0, length - idx);
      const next = [...digits];
      for (let i = 0; i < slice.length; i++) {
        next[idx + i] = slice[i] ?? "";
      }
      const joined = next.join("");
      onChange(joined);
      if (joined.length === length && !joined.includes("")) {
        onComplete?.(joined);
      }
      const focusTarget = Math.min(idx + slice.length, length - 1);
      const target = refs.current[focusTarget];
      if (target) target.focus();
    },
    [digits, length, onChange, onComplete],
  );

  return (
    <div
      className="inline-flex items-center gap-2"
      role="group"
      aria-label="OTP code"
      // Force the cells to read left-to-right even under RTL layout.
      dir="ltr"
    >
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="\d*"
          autoComplete="one-time-code"
          maxLength={1}
          value={d}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-label={`الخانة ${i + 1}`}
          onChange={(e) => setDigit(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => onPaste(i, e)}
          onFocus={(e) => {
            e.target.select();
            setFocusIndex(i);
          }}
          className={cn(
            "h-12 w-10 rounded-lg border bg-white text-center text-xl font-semibold text-ink-900",
            "focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500",
            "disabled:bg-ink-50 disabled:text-ink-400 transition-colors",
            invalid ? "border-error-500" : i === focusIndex ? "border-brand-500" : "border-ink-200",
          )}
        />
      ))}
    </div>
  );
}
