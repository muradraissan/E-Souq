import { Badge, type BadgeVariant } from "@/components/ui";

const STATUS_CONFIG: Record<string, { label: string; variant: BadgeVariant }> = {
  pending:    { label: "بانتظار التأكيد", variant: "warning" },
  confirmed:  { label: "مؤكَّد",          variant: "info" },
  preparing:  { label: "قيد التجهيز",     variant: "info" },
  shipped:    { label: "تم الشحن",        variant: "info" },
  delivered:  { label: "تم التسليم",      variant: "success" },
  cancelled:  { label: "ملغي",            variant: "neutral" },
  refunded:   { label: "تم الاسترجاع",    variant: "neutral" },
};

export function OrderStatusBadge({ status }: { status: string }) {
  const conf = STATUS_CONFIG[status] ?? { label: status, variant: "neutral" as BadgeVariant };
  return <Badge variant={conf.variant}>{conf.label}</Badge>;
}
