import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

export interface ErrorStateProps {
  title?: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title = "حدث خطأ غير متوقع",
  description,
  onRetry,
  retryLabel = "إعادة المحاولة",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center text-center py-10 px-4 bg-error-50/50 border border-error-500/20 rounded-xl",
        className,
      )}
    >
      <AlertCircle className="h-8 w-8 text-error-600 mb-3" aria-hidden />
      <div className="text-base font-semibold text-ink-900">{title}</div>
      {description ? (
        <div className="mt-1 text-sm text-ink-700 max-w-md whitespace-pre-line">{description}</div>
      ) : null}
      {onRetry ? (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
