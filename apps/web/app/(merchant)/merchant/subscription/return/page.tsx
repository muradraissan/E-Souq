"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { fetchSubscription } from "@/lib/merchant-api";

export default function SubscriptionReturnPage() {
  return (
    <Suspense fallback={null}>
      <SubscriptionReturnInner />
    </Suspense>
  );
}

function SubscriptionReturnInner() {
  const search = useSearchParams();
  const router = useRouter();
  const status = search.get("status") ?? "pending";
  const [activated, setActivated] = useState<boolean | null>(null);

  // After the gateway hop, /payments/[ref]/return processed the payment and
  // redirected here with status=paid. We re-check the merchant's subscription
  // to confirm it actually flipped to active before showing success.
  useEffect(() => {
    if (status !== "paid") return;
    let cancelled = false;
    void (async () => {
      const res = await fetchSubscription().catch(() => null);
      if (cancelled) return;
      const sub = res?.subscription ?? null;
      const isActive = sub?.status === "active" && sub.days_remaining > 0;
      setActivated(isActive);
    })();
    return () => {
      cancelled = true;
    };
  }, [status]);

  if (status === "paid") {
    if (activated === null) {
      return <Centered><LoadingSpinner size="lg" /><p className="mt-4 text-ink-700">جاري التحقق من الاشتراك...</p></Centered>;
    }
    if (activated) {
      return (
        <Centered>
          <span className="rounded-full bg-success-50 p-4 text-success-700"><CheckCircle2 className="h-10 w-10" aria-hidden /></span>
          <h1 className="text-2xl font-bold text-ink-900">تم تجديد الاشتراك</h1>
          <p className="text-sm text-ink-700 max-w-md">متجرك الآن نشط وظاهر للعملاء. يمكنك المتابعة في إدارة منتجاتك وطلباتك.</p>
          <div className="flex gap-2">
            <Button onClick={() => router.replace("/merchant/dashboard")}>اللوحة الرئيسية</Button>
            <Link href="/merchant/subscription" className="contents"><Button variant="secondary">عرض الاشتراك</Button></Link>
          </div>
        </Centered>
      );
    }
    return (
      <Centered>
        <span className="rounded-full bg-warning-50 p-4 text-warning-700"><AlertCircle className="h-10 w-10" aria-hidden /></span>
        <h1 className="text-xl font-bold text-ink-900">جاري تأكيد الدفع</h1>
        <p className="text-sm text-ink-700">قد يستغرق التحقق دقيقة. يمكنك تحديث الصفحة بعد قليل.</p>
        <Link href="/merchant/subscription" className="contents"><Button>عرض الاشتراك</Button></Link>
      </Centered>
    );
  }

  return (
    <Centered>
      <span className="rounded-full bg-error-50 p-4 text-error-700"><AlertCircle className="h-10 w-10" aria-hidden /></span>
      <h1 className="text-xl font-bold text-ink-900">تعذر إتمام الدفع</h1>
      <p className="text-sm text-ink-700">يمكنك المحاولة مجدداً من صفحة الاشتراك.</p>
      <Link href="/merchant/subscription" className="contents"><Button>عودة</Button></Link>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card>
        <CardBody className="flex flex-col items-center gap-4 py-12 text-center">{children}</CardBody>
      </Card>
    </div>
  );
}
