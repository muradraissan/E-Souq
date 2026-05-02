import { cn } from "@/lib/cn";

export interface SkeletonProps {
  className?: string;
  rounded?: "sm" | "md" | "lg" | "full";
}

const roundedClasses: Record<NonNullable<SkeletonProps["rounded"]>, string> = {
  sm: "rounded",
  md: "rounded-md",
  lg: "rounded-lg",
  full: "rounded-full",
};

export function Skeleton({ className, rounded = "md" }: SkeletonProps) {
  return (
    <span
      role="status"
      aria-label="جار التحميل"
      className={cn("block bg-ink-200 animate-pulse", roundedClasses[rounded], className)}
    />
  );
}
