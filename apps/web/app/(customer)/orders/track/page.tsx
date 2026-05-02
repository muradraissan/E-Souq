"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { useToast } from "@/components/ui/Toast";
import { normalizeIraqiPhone } from "@/lib/phone";
import { fetchOrderByNumber, CustomerApiError } from "@/lib/customer-api";

export default function TrackPage() {
  return (
    <Suspense fallback={null}>
      <TrackPageInner />
    </Suspense>
  );
}

function TrackPageInner() {
  const router = useRouter();
  const search = useSearchParams();
  const { push } = useToast();

  const [orderNumber, setOrderNumber] = useState(search.get("order") ?? "");
  const [phone, setPhone] = useState(search.get("phone") ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const o = search.get("order");
    const p = search.get("phone");
    if (o && p) {
      // Auto-submit when both arrive in the URL (e.g. from a confirmation deep link)
      void doTrack(o, p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function doTrack(o: string, p: string) {
    const newErrors: Record<string, string> = {};
    if (!o.trim()) newErrors.order = "أدخل رقم الطلب";
    const canonical = normalizeIraqiPhone(p);
    if (!canonical) newErrors.phone = "رقم هاتف غير صحيح";
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }
    setSubmitting(true);
    setErrors({});
    try {
      await fetchOrderByNumber(o.trim(), canonical!);
      router.push(`/orders/${encodeURIComponent(o.trim())}?phone=${encodeURIComponent(canonical!)}`);
    } catch (e) {
      if (e instanceof CustomerApiError && e.code === "RESOURCE_001") {
        push({ variant: "error", title: "لم نجد طلباً مطابقاً", description: "تحقق من رقم الطلب ورقم الهاتف." });
      } else {
        push({ variant: "error", title: e instanceof Error ? e.message : "خطأ غير متوقع" });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card>
        <CardHeader>
          <h1 className="text-xl font-bold text-ink-900">تتبع طلبك</h1>
          <p className="text-sm text-ink-600">أدخل رقم الطلب ورقم الهاتف الذي استخدمته عند الطلب.</p>
        </CardHeader>
        <CardBody>
          <form onSubmit={(e) => { e.preventDefault(); void doTrack(orderNumber, phone); }} className="flex flex-col gap-4">
            <FormField label="رقم الطلب" required error={errors.order}>
              {({ inputId }) => (
                <Input id={inputId} value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="SOUQ-2026-000001" dir="ltr" invalid={!!errors.order} disabled={submitting} />
              )}
            </FormField>
            <FormField label="رقم الهاتف" required error={errors.phone}>
              {() => <PhoneInput value={phone} onChange={setPhone} invalid={!!errors.phone} disabled={submitting} />}
            </FormField>
            <Button type="submit" loading={submitting} fullWidth>تتبع</Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
