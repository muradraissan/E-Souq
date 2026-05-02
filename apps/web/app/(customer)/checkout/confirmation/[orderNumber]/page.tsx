"use client";
import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

export default function ConfirmationPage({ params }: { params: { orderNumber: string } }) {
  return (
    <Suspense fallback={null}>
      <ConfirmationPageInner orderNumber={params.orderNumber} />
    </Suspense>
  );
}

function ConfirmationPageInner({ orderNumber }: { orderNumber: string }) {
  const search = useSearchParams();
  const count = Math.max(1, Number(search.get("count") ?? "1"));
  const phone = search.get("phone");
  const paid = search.get("paid") === "1";

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <Card>
        <CardBody className="flex flex-col items-center gap-4 py-10 text-center">
          <span className="rounded-full bg-success-50 p-4 text-success-700">
            <CheckCircle2 className="h-10 w-10" aria-hidden />
          </span>
          <h1 className="text-2xl font-bold text-ink-900">تم استلام طلبك</h1>
          <p className="text-ink-700">
            رقم الطلب: <span className="font-mono font-bold text-brand-700">{orderNumber}</span>
            {count > 1 ? <span className="ms-2 text-ink-500 text-sm">(و{count - 1} طلب آخر — يظهر كل طلب لكل متجر بشكل منفصل)</span> : null}
          </p>
          <p className="max-w-md text-sm text-ink-600">
            {paid
              ? "تم استلام الدفع بنجاح. سيقوم التاجر بتجهيز طلبك خلال يوم عمل وتستلمه خلال ٢-٤ أيام."
              : "سيقوم التاجر بتأكيد طلبك خلال يوم عمل. ستستلم منتجاتك خلال ٢-٤ أيام، الدفع عند الاستلام."}
          </p>

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {phone ? (
              <Link href={`/orders/track?order=${encodeURIComponent(orderNumber)}&phone=${encodeURIComponent(phone)}`} className="contents">
                <Button>تتبع طلبك</Button>
              </Link>
            ) : (
              <Link href={`/orders/${encodeURIComponent(orderNumber)}`} className="contents">
                <Button>عرض الطلب</Button>
              </Link>
            )}
            <Link href="/stores" className="contents">
              <Button variant="secondary">متابعة التسوق</Button>
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
