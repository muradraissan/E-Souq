"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  cancelOrderApi,
  CustomerApiError,
  fetchOrderByNumber,
  type OrderDto,
} from "@/lib/customer-api";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { OrderStatusBadge } from "@/components/customer/OrderStatusBadge";
import { GOVERNORATES } from "@souq/shared";
import { formatDateTime, formatIQD } from "@/lib/format";

export default function OrderDetailPage({ params }: { params: { orderNumber: string } }) {
  return (
    <Suspense fallback={null}>
      <OrderDetailPageInner orderNumber={params.orderNumber} />
    </Suspense>
  );
}

function OrderDetailPageInner({ orderNumber }: { orderNumber: string }) {
  const search = useSearchParams();
  const router = useRouter();
  const { push } = useToast();
  // Guest tracking flow may pass ?phone=
  const guestPhone = search.get("phone");

  const [order, setOrder] = useState<OrderDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const ord = await fetchOrderByNumber(orderNumber, guestPhone ?? undefined);
      setOrder(ord);
    } catch (e) {
      if (e instanceof CustomerApiError && e.code === "RESOURCE_001") setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [orderNumber, guestPhone]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onCancel = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      await cancelOrderApi(order.id, guestPhone ?? undefined);
      push({ variant: "success", title: "تم إلغاء الطلب" });
      setConfirmCancel(false);
      await reload();
    } catch (e) {
      const msg = e instanceof CustomerApiError ? e.message : e instanceof Error ? e.message : "تعذر الإلغاء";
      push({ variant: "error", title: msg });
    } finally {
      setCancelling(false);
    }
  };

  if (loading) return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;
  if (notFound || !order) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20">
        <ErrorState
          title="الطلب غير موجود"
          description="تأكد من رقم الطلب ورقم الهاتف وحاول مرة أخرى."
          retryLabel="عودة"
          onRetry={() => router.push("/orders/track")}
        />
      </div>
    );
  }

  const govLabel = GOVERNORATES.find((g) => g.slug === order.shipping_address.governorate)?.ar ?? order.shipping_address.governorate;
  const canCancel = order.status === "pending";

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink-900">طلب {order.order_number}</h1>
          <p className="text-sm text-ink-500">{formatDateTime(order.placed_at)}</p>
        </div>
        <div className="flex items-center gap-2">
          <OrderStatusBadge status={order.status} />
          {canCancel ? (
            <Button variant="destructive" onClick={() => setConfirmCancel(true)}>إلغاء الطلب</Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><h2 className="font-semibold text-ink-900">المنتجات</h2></CardHeader>
          <CardBody>
            <ul className="divide-y divide-ink-100">
              {order.items.map((it) => (
                <li key={it.id} className="flex items-center gap-3 py-3">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded bg-ink-100">
                    {it.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.image} alt="" className="h-full w-full object-cover" />
                    ) : null}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-ink-900 line-clamp-1">{it.name}</div>
                    <div className="text-xs text-ink-500">{formatIQD(it.unit_price)} × {it.quantity}</div>
                  </div>
                  <div className="font-semibold text-ink-900">{formatIQD(it.total_price)}</div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-col gap-1 border-t border-ink-100 pt-3 text-sm">
              <div className="flex justify-between"><span className="text-ink-600">المجموع الفرعي</span><span>{formatIQD(order.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-ink-600">الشحن</span><span>{formatIQD(order.shipping_fee)}</span></div>
              <div className="flex justify-between text-base font-bold"><span>الإجمالي</span><span>{formatIQD(order.total)}</span></div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader><h2 className="font-semibold text-ink-900">عنوان التوصيل</h2></CardHeader>
          <CardBody className="text-sm">
            <Row label="المحافظة" value={govLabel} />
            <Row label="المدينة" value={order.shipping_address.city} />
            <Row label="الحي" value={order.shipping_address.area} />
            <Row label="العنوان" value={order.shipping_address.street} />
            {order.shipping_address.landmark ? <Row label="معالم مميزة" value={order.shipping_address.landmark} /> : null}
            <Row label="هاتف التوصيل" value={<span dir="ltr">{order.shipping_address.phone}</span>} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader><h2 className="font-semibold text-ink-900">حالة الطلب</h2></CardHeader>
          <CardBody>
            <ol className="flex flex-col gap-3 text-sm">
              <Step done label="تم استلام الطلب" at={order.placed_at} />
              <Step done={!!order.confirmed_at} label="تم تأكيد الطلب" at={order.confirmed_at} />
              <Step done={!!order.shipped_at} label="تم الشحن" at={order.shipped_at} />
              <Step done={!!order.delivered_at} label="تم التسليم" at={order.delivered_at} />
              {order.cancelled_at ? <Step done label="تم الإلغاء" at={order.cancelled_at} /> : null}
            </ol>
          </CardBody>
        </Card>
      </div>

      <Modal
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="إلغاء الطلب"
        description="سيُعاد المخزون فوراً ولا يمكن التراجع عن الإلغاء."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmCancel(false)} disabled={cancelling}>تراجع</Button>
            <Button variant="destructive" loading={cancelling} onClick={onCancel}>تأكيد الإلغاء</Button>
          </>
        }
      >
        <p className="text-sm text-ink-700">هل أنت متأكد من إلغاء هذا الطلب؟</p>
      </Modal>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1.5">
      <span className="text-ink-500">{label}</span>
      <span className="text-ink-900 text-end">{value}</span>
    </div>
  );
}

function Step({ done, label, at }: { done: boolean; label: string; at: string | null }) {
  return (
    <li className="flex items-center gap-3">
      <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-success-50 text-success-700" : "bg-ink-100 text-ink-400"}`}>
        {done ? "✓" : "•"}
      </span>
      <span className="flex-1">
        <span className={done ? "text-ink-900" : "text-ink-500"}>{label}</span>
        {done && at ? <span className="ms-2 text-xs text-ink-500">{formatDateTime(at)}</span> : null}
      </span>
    </li>
  );
}
