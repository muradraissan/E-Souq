import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function ProductGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5", className)}>
      {children}
    </div>
  );
}
