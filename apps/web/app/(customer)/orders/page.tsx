"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchMyOrders, type OrderDto } from "@/lib/customer-api";
import { useCustomerAuth } from "@/hooks/useAuth";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, type TableColumn } from "@/components/ui/Table";
import { OrderStatusBadge } from "@/components/customer/OrderStatusBadge";
import { formatIQD, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/Button";

export default function MyOrdersPage() {
  const { user, loading: authLoading } = useCustomerAuth();
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetchMyOrders();
        if (!cancelled) setOrders(res.orders);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  if (authLoading || loading) return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="سجل الدخول لعرض طلباتك"
          description="يمكنك تتبع طلبات الضيف من خلال صفحة التتبع."
          action={
            <div className="flex gap-2">
              <Link href="/auth/otp" className="contents"><Button>تسجيل الدخول</Button></Link>
              <Link href="/orders/track" className="contents"><Button variant="secondary">تتبع طلب ضيف</Button></Link>
            </div>
          }
        />
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="لا توجد طلبات بعد"
          description="ابدأ التسوّق وستظهر طلباتك هنا."
          action={<Link href="/stores" className="contents"><Button>تصفح المتاجر</Button></Link>}
        />
      </div>
    );
  }

  const columns: TableColumn<OrderDto>[] = [
    { key: "order_number", header: "رقم الطلب", cell: (o) => <Link href={`/orders/${o.order_number}`} className="font-mono font-bold text-brand-700 hover:text-brand-800">{o.order_number}</Link> },
    { key: "store",        header: "المتجر",   cell: (o) => o.store.name },
    { key: "status",       header: "الحالة",   cell: (o) => <OrderStatusBadge status={o.status} /> },
    { key: "total",        header: "المجموع",  cell: (o) => formatIQD(o.total), align: "end" },
    { key: "placed_at",    header: "التاريخ",  cell: (o) => formatDateTime(o.placed_at), hideOnMobile: true },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="mb-4 text-2xl font-bold text-ink-900">طلباتي</h1>
      <Table columns={columns} rows={orders} rowKey={(o) => o.id} />
    </div>
  );
}
