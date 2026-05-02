"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle, Package, ShoppingBag, Store as StoreIcon, AlertCircle } from "lucide-react";
import { useMerchantAuth } from "@/hooks/useAuth";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { fetchStore, listProducts, fetchSubscription, type SubscriptionDto } from "@/lib/merchant-api";
import { ApiClientError } from "@/lib/api-client";
import { ERROR_CODES } from "@souq/shared";

interface DashboardData {
  hasStore: boolean;
  productCount: number;
  subscription: SubscriptionDto | null;
}

export default function MerchantDashboardPage() {
  const { user, merchant, loading: authLoading } = useMerchantAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setErr(null);
      try {
        // Fire all three in parallel; the store call may legitimately 404 when
        // the merchant hasn't created their store yet — anything else rethrows.
        const [storeRes, productsRes, subRes] = await Promise.allSettled([
          fetchStore(),
          listProducts({ page: 1, page_size: 1 }),
          fetchSubscription(),
        ]);

        let hasStore = false;
        if (storeRes.status === "fulfilled") {
          hasStore = true;
        } else if (
          storeRes.reason instanceof ApiClientError &&
          storeRes.reason.error.code !== ERROR_CODES.RESOURCE_001
        ) {
          throw storeRes.reason;
        }

        const productCount =
          productsRes.status === "fulfilled" ? productsRes.value.meta.total : 0;
        const subscription =
          subRes.status === "fulfilled" ? subRes.value.subscription : null;

        if (!cancelled) {
          setData({ hasStore, productCount, subscription });
        }
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "تعذر تحميل البيانات");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  if (authLoading || loading) {
    return (
      <div className="flex justify-center py-20">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (err) {
    return (
      <div role="alert" className="rounded-xl border border-error-500/30 bg-error-50 p-4 text-error-800">
        {err}
      </div>
    );
  }

  const sub = data?.subscription ?? null;
  const subActive = sub?.status === "active" && sub.days_remaining > 0;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold text-ink-900">أهلاً، {user?.full_name}</h1>
        <p className="text-sm text-ink-600">{merchant?.business_name ?? "—"}</p>
      </header>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-ink-900">الاشتراك</h2>
            {sub === null ? (
              <Badge variant="warning">لا يوجد اشتراك</Badge>
            ) : subActive ? (
              <Badge variant="success">نشط</Badge>
            ) : (
              <Badge variant="error">منتهي</Badge>
            )}
          </div>
        </CardHeader>
        <CardBody className="text-sm flex flex-col gap-2">
          {sub === null ? (
            <p className="text-ink-700">لم تشترك بعد. يجب تفعيل الاشتراك لإنشاء المتجر وإضافة المنتجات.</p>
          ) : (
            <>
              <div className="flex justify-between">
                <span className="text-ink-500">الخطة</span>
                <span>{sub.plan.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-500">الأيام المتبقية</span>
                <span className={subActive ? "text-success-700" : "text-error-700"}>
                  {sub.days_remaining} يوم
                </span>
              </div>
            </>
          )}
          <Link
            href="/merchant/subscription"
            className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
          >
            عرض تفاصيل الاشتراك
          </Link>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard icon={<Package className="h-5 w-5" />} label="المنتجات" value={data?.productCount ?? 0} />
        <StatCard icon={<ShoppingBag className="h-5 w-5" />} label="طلبات اليوم" value={0} hint="يفعّل في المرحلة 5" />
        <StatCard icon={<AlertCircle className="h-5 w-5" />} label="طلبات بانتظار التأكيد" value={0} hint="يفعّل في المرحلة 5" />
      </div>

      <Card>
        <CardHeader>
          <h2 className="font-semibold text-ink-900">اكمل إعداد متجرك</h2>
        </CardHeader>
        <CardBody className="flex flex-col gap-2">
          <Step done={subActive} label="تفعيل الاشتراك" href="/merchant/subscription" />
          <Step done={!!data?.hasStore} label="إنشاء المتجر" href="/merchant/store" />
          <Step
            done={(data?.productCount ?? 0) > 0}
            label="إضافة أول منتج"
            href={data?.hasStore ? "/merchant/products/new" : "/merchant/store"}
          />
        </CardBody>
      </Card>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <Card>
      <CardBody className="flex items-start gap-3">
        <span className="text-brand-600 mt-1">{icon}</span>
        <div className="flex-1">
          <div className="text-xs text-ink-500">{label}</div>
          <div className="text-2xl font-bold text-ink-900">{value}</div>
          {hint ? <div className="text-xs text-ink-400 mt-0.5">{hint}</div> : null}
        </div>
      </CardBody>
    </Card>
  );
}

function Step({ done, label, href }: { done: boolean; label: string; href: string }) {
  const Icon = done ? CheckCircle2 : Circle;
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 rounded-lg border border-ink-100 bg-white p-3 hover:bg-ink-50"
    >
      <span className="flex items-center gap-3">
        <Icon className={done ? "h-5 w-5 text-success-600" : "h-5 w-5 text-ink-400"} aria-hidden />
        <span className={done ? "text-ink-500 line-through" : "text-ink-900 font-medium"}>{label}</span>
      </span>
      <StoreIcon className="h-4 w-4 text-ink-400" aria-hidden />
    </Link>
  );
}
