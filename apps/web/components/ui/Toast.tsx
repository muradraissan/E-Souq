"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from "lucide-react";
import { cn } from "@/lib/cn";

export type ToastVariant = "info" | "success" | "warning" | "error";

export interface Toast {
  id: string;
  variant: ToastVariant;
  title: ReactNode;
  description?: ReactNode;
  action?: { label: string; onClick: () => void };
  durationMs?: number;
}

interface ToastContextValue {
  push: (t: Omit<Toast, "id">) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const VARIANT_STYLES: Record<ToastVariant, { wrap: string; iconColor: string; Icon: typeof Info }> = {
  info:    { wrap: "bg-white border-info-500/20",    iconColor: "text-info-600",    Icon: Info },
  success: { wrap: "bg-white border-success-500/20", iconColor: "text-success-600", Icon: CheckCircle2 },
  warning: { wrap: "bg-white border-warning-500/20", iconColor: "text-warning-600", Icon: AlertTriangle },
  error:   { wrap: "bg-white border-error-500/20",   iconColor: "text-error-600",   Icon: XCircle },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: string): void => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (t: Omit<Toast, "id">): string => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const toast: Toast = { id, ...t };
      setToasts((prev) => [...prev, toast]);
      const ms = toast.durationMs ?? 4500;
      if (ms > 0) {
        const handle = setTimeout(() => dismiss(id), ms);
        timers.current.set(id, handle);
      }
      return id;
    },
    [dismiss],
  );

  useEffect(() => () => {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current.clear();
  }, []);

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        // RTL: the visual "top-left" is start-side of the screen.
        // We pin the stack to top + inline-start so the corner mirrors correctly.
        className="fixed top-4 start-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none"
        aria-live="polite"
        aria-atomic
      >
        {toasts.map((t) => {
          const styles = VARIANT_STYLES[t.variant];
          const Icon = styles.Icon;
          return (
            <div
              key={t.id}
              role={t.variant === "error" || t.variant === "warning" ? "alert" : "status"}
              className={cn(
                "pointer-events-auto rounded-lg border shadow-lg p-3 flex items-start gap-3 animate-slide-down",
                styles.wrap,
              )}
            >
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", styles.iconColor)} aria-hidden />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-ink-900">{t.title}</div>
                {t.description ? (
                  <div className="mt-0.5 text-xs text-ink-600">{t.description}</div>
                ) : null}
                {t.action ? (
                  <button
                    type="button"
                    onClick={() => {
                      t.action?.onClick();
                      dismiss(t.id);
                    }}
                    className="mt-2 text-xs font-medium text-brand-700 hover:text-brand-800"
                  >
                    {t.action.label}
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="إغلاق"
                className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded text-ink-400 hover:bg-ink-100 hover:text-ink-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
