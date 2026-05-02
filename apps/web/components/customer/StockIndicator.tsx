import { cn } from "@/lib/cn";

const LOW_STOCK_THRESHOLD = 5;

export function StockIndicator({ stock, className }: { stock: number; className?: string }) {
  if (stock <= 0) return <span className={cn("text-sm font-medium text-error-600", className)}>نفذت الكمية</span>;
  if (stock <= LOW_STOCK_THRESHOLD)
    return <span className={cn("text-sm text-warning-700", className)}>كمية محدودة ({stock} متبقية)</span>;
  return <span className={cn("text-sm text-success-700", className)}>متوفر</span>;
}
