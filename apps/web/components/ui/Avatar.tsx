import { cn } from "@/lib/cn";

export interface AvatarProps {
  name?: string;
  src?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const sizeClasses: Record<NonNullable<AvatarProps["size"]>, string> = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
};

function initialsFromName(name?: string): string {
  if (!name) return "؟";
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) return "؟";
  const first = parts[0]?.[0] ?? "";
  const second = parts[1]?.[0] ?? "";
  return (first + second).toUpperCase();
}

export function Avatar({ name, src, size = "md", className }: AvatarProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-full bg-brand-100 text-brand-800 font-semibold overflow-hidden",
        sizeClasses[size],
        className,
      )}
      aria-label={name ?? "user"}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name ?? ""} className="h-full w-full object-cover" />
      ) : (
        initialsFromName(name)
      )}
    </span>
  );
}
