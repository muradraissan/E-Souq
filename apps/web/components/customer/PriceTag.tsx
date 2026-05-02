import { cn } from "@/lib/cn";
import { formatIQD } from "@/lib/format";

export interface PriceTagProps {
  price: number;
  compareAt?: number | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const sizeClasses: Record<NonNullable<PriceTagProps["size"]>, string> = {
  sm: "text-sm",
  md: "text-base",
  lg: "text-2xl",
};

export function PriceTag({ price, compareAt, size = "md", className }: PriceTagProps) {
  const discounted = compareAt && compareAt > price;
  return (
    <span className={cn("inline-flex items-baseline gap-2", sizeClasses[size], className)}>
      <span className="font-bold text-ink-900">{formatIQD(price)}</span>
      {discounted ? (
        <span className="text-xs text-ink-400 line-through">{formatIQD(compareAt!)}</span>
      ) : null}
    </span>
  );
}
