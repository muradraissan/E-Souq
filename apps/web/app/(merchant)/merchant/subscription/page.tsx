"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { Modal } from "@/components/ui/Modal";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { useToast } from "@/components/ui/Toast";
import {
  fetchSubscription,
  renewSubscription,
  type SubscriptionDto,
} from "@/lib/merchant-api";
import { formatIQD, formatDate } from "@/lib/format";

export default function SubscriptionPage() {
  const [sub, setSub] = useState<SubscriptionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewMethod, setRenewMethod] = useState<"zaincash" | "kicard">("zaincash");
  const [renewing, setRenewing] = useState(false);
  const { push } = useToast();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetchSubscription();
        if (!cancelled) setSub(res.subscription);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;

  const active = sub?.status === "active" && sub.days_remaining > 0;

  const onRenew = async () => {
    setRenewing(true);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const result = await renewSubscription(renewMethod, idempotencyKey);
      // External navigation — leave the SPA shell.
      window.location.href = result.redirect_url;
    } catch (e) {
      push({ variant: "error", title: e instanceof Error ? e.message : "خطأ" });
      setRenewing(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold text-ink-900">الاشتراك</h1>
        <p className="text-sm text-ink-600">
          اشتراك متجرك يضمن ظهوره للعملاء وإمكانية إدارة المنتجات.
        </p>
      </header>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-ink-900">الحالة الحالية</h2>
            {sub === null ? (
              <Badge variant="warning">لا يوجد اشتراك</Badge>
            ) : active ? (
              <Badge variant="success">نشط</Badge>
            ) : (
              <Badge variant="error">منتهي</Badge>
            )}
          </div>
        </CardHeader>
        <CardBody className="text-sm flex flex-col gap-2">
          {sub === null ? (
            <p className="text-ink-700">
              لم تشترك بعد. اضغط "تجديد الاشتراك" لتفعيل متجرك واستقبال الطلبات.
            </p>
          ) : (
            <>
              <Row label="الخطة" value={sub.plan.name} />
              <Row label="السعر الشهري" value={formatIQD(sub.plan.price_monthly)} />
              <Row label="تاريخ البدء" value={formatDate(sub.starts_at)} />
              <Row label="تاريخ الانتهاء" value={formatDate(sub.expires_at)} />
              <Row label="الأيام المتبقية" value={`${sub.days_remaining} يوم`} />
            </>
          )}
        </CardBody>
      </Card>

      <div className="flex justify-end">
        <Button onClick={() => setRenewOpen(true)}>
          {sub === null || !active ? "تفعيل الاشتراك" : "تجديد الاشتراك"}
        </Button>
      </div>

      <Modal
        open={renewOpen}
        onClose={() => !renewing && setRenewOpen(false)}
        title={sub === null || !active ? "تفعيل الاشتراك" : "تجديد الاشتراك"}
        description={`الخطة الأساسية — ${sub ? formatIQD(sub.plan.price_monthly) : ""} شهرياً`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenewOpen(false)} disabled={renewing}>إلغاء</Button>
            <Button onClick={onRenew} loading={renewing}>متابعة الدفع</Button>
          </>
        }
      >
        <p className="text-sm text-ink-700 mb-3">اختر طريقة الدفع:</p>
        <RadioGroup
          value={renewMethod}
          onChange={(v) => setRenewMethod(v as "zaincash" | "kicard")}
          options={[
            { value: "zaincash", label: "زين كاش", hint: "ادفع عبر محفظة زين كاش" },
            { value: "kicard", label: "كي كارد", hint: "ادفع باستخدام بطاقة كي كارد" },
          ]}
        />
        <p className="mt-3 text-xs text-ink-500">
          الدفع عند الاستلام غير متاح للاشتراكات.
          {sub && active ? " سيتم تمديد اشتراكك الحالي ٣٠ يوماً إضافياً من تاريخ انتهائه." : null}
        </p>
      </Modal>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-ink-500">{label}</span>
      <span className="text-ink-900">{value}</span>
    </div>
  );
}
