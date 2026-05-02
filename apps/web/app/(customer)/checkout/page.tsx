"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { GOVERNORATES, ShippingAddressSchema, type PaymentMethodInput } from "@souq/shared";
import { useCart } from "@/hooks/useCart";
import { useCustomerAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { formatIQD } from "@/lib/format";
import { postCheckout, CustomerApiError } from "@/lib/customer-api";
import { normalizeIraqiPhone } from "@/lib/phone";

export default function CheckoutPage() {
  const router = useRouter();
  const { items, loading, subtotal, refresh } = useCart();
  const { user, loading: authLoading } = useCustomerAuth();
  const { push } = useToast();

  // Form state
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [governorate, setGovernorate] = useState("baghdad");
  const [city, setCity] = useState("");
  const [area, setArea] = useState("");
  const [street, setStreet] = useState("");
  const [landmark, setLandmark] = useState("");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodInput>("cash_on_delivery");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Default the delivery phone to the user's phone once auth resolves.
  useEffect(() => {
    if (!authLoading && user && !deliveryPhone) {
      setDeliveryPhone(user.phone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user]);

  const itemCount = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items]);

  if (loading || authLoading) {
    return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="السلة فارغة — لا يمكن إتمام الطلب"
          action={<Link href="/stores" className="contents"><Button>تصفح المتاجر</Button></Link>}
        />
      </div>
    );
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const newErrors: Record<string, string> = {};

    if (!user) {
      if (guestName.trim().length < 2) newErrors.guest_name = "الاسم مطلوب";
      const canonical = normalizeIraqiPhone(guestPhone);
      if (!canonical) newErrors.guest_phone = "رقم هاتف غير صحيح";
    }
    const canonicalDelivery = normalizeIraqiPhone(deliveryPhone);
    if (!canonicalDelivery) newErrors.delivery_phone = "رقم هاتف التوصيل غير صحيح";

    const addressParse = ShippingAddressSchema.safeParse({
      governorate,
      city: city.trim(),
      area: area.trim(),
      street: street.trim(),
      ...(landmark.trim() ? { landmark: landmark.trim() } : {}),
      phone: canonicalDelivery ?? deliveryPhone,
    });
    if (!addressParse.success) {
      for (const issue of addressParse.error.issues) {
        const k = String(issue.path[0] ?? "_");
        if (!newErrors[k]) newErrors[k] = issue.message;
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const result = await postCheckout(
        {
          ...(user ? {} : { guest_name: guestName.trim(), guest_phone: normalizeIraqiPhone(guestPhone)! }),
          shipping_address: {
            governorate,
            city: city.trim(),
            area: area.trim(),
            street: street.trim(),
            ...(landmark.trim() ? { landmark: landmark.trim() } : {}),
            phone: canonicalDelivery!,
          },
          payment_method: paymentMethod,
          ...(notes.trim() ? { notes_to_merchant: notes.trim() } : {}),
        },
        idempotencyKey,
      );

      await refresh(); // server cleared the cart; reflect locally

      const first = result.orders[0];
      if (!first) throw new Error("لم يتم إنشاء أي طلب");

      // For electronic payments, the backend returned a real gateway URL.
      // Stash the remaining payments in sessionStorage so the return page can
      // walk through them sequentially after each one completes.
      if (result.redirect_url && result.pending_payments.length > 0) {
        const queue = result.pending_payments.slice(1).map((p) => ({
          order_number: p.order_number,
          gateway_ref_id: p.gateway_ref_id,
          redirect_url: p.redirect_url,
        }));
        const guestPhoneNorm = !user ? normalizeIraqiPhone(guestPhone) : null;
        const queuePayload = {
          remaining: queue,
          all_order_numbers: result.orders.map((o) => o.orderNumber),
          ...(guestPhoneNorm ? { guest_phone: guestPhoneNorm } : {}),
        };
        sessionStorage.setItem("souq_payment_queue", JSON.stringify(queuePayload));
        // External URL — full navigation, not router.push.
        window.location.href = result.redirect_url;
        return;
      }

      // COD path: no redirect, straight to confirmation.
      const params = new URLSearchParams();
      params.set("count", String(result.orders.length));
      if (!user && normalizeIraqiPhone(guestPhone)) params.set("phone", normalizeIraqiPhone(guestPhone)!);
      router.push(`/checkout/confirmation/${first.orderNumber}?${params.toString()}`);
    } catch (e) {
      if (e instanceof CustomerApiError) {
        if (e.code === "CART_002") {
          push({ variant: "error", title: "الكمية لم تعد متوفرة", description: "حدّث السلة وأعد المحاولة." });
        } else {
          push({ variant: "error", title: e.message });
        }
      } else {
        push({ variant: "error", title: e instanceof Error ? e.message : "خطأ غير متوقع" });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="mb-4 text-2xl font-bold text-ink-900">إتمام الطلب</h1>

      <form onSubmit={onSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-4">
          {!user ? (
            <Card>
              <CardHeader><h2 className="font-semibold text-ink-900">بيانات العميل</h2></CardHeader>
              <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField label="الاسم الكامل" required error={errors.guest_name}>
                  {({ inputId }) => (
                    <Input id={inputId} value={guestName} onChange={(e) => setGuestName(e.target.value)} invalid={!!errors.guest_name} disabled={submitting} />
                  )}
                </FormField>
                <FormField label="رقم الهاتف" required error={errors.guest_phone}>
                  {() => <PhoneInput value={guestPhone} onChange={setGuestPhone} invalid={!!errors.guest_phone} disabled={submitting} />}
                </FormField>
              </CardBody>
            </Card>
          ) : null}

          <Card>
            <CardHeader><h2 className="font-semibold text-ink-900">عنوان التوصيل</h2></CardHeader>
            <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField label="المحافظة" required error={errors.governorate}>
                {({ inputId }) => (
                  <Select id={inputId} value={governorate} onChange={(e) => setGovernorate(e.target.value)} disabled={submitting}>
                    {GOVERNORATES.map((g) => (
                      <option key={g.slug} value={g.slug}>{g.ar}</option>
                    ))}
                  </Select>
                )}
              </FormField>
              <FormField label="المدينة / المنطقة" required error={errors.city}>
                {({ inputId }) => <Input id={inputId} value={city} onChange={(e) => setCity(e.target.value)} invalid={!!errors.city} disabled={submitting} />}
              </FormField>
              <FormField label="الحي" required error={errors.area}>
                {({ inputId }) => <Input id={inputId} value={area} onChange={(e) => setArea(e.target.value)} invalid={!!errors.area} disabled={submitting} />}
              </FormField>
              <FormField label="رقم هاتف للتوصيل" required error={errors.phone ?? errors.delivery_phone}>
                {() => <PhoneInput value={deliveryPhone} onChange={setDeliveryPhone} invalid={!!(errors.phone || errors.delivery_phone)} disabled={submitting} />}
              </FormField>
              <FormField label="الشارع وعلامة مميزة" required error={errors.street} className="md:col-span-2">
                {({ inputId }) => (
                  <Textarea id={inputId} value={street} onChange={(e) => setStreet(e.target.value)} invalid={!!errors.street} disabled={submitting} rows={2} />
                )}
              </FormField>
              <FormField label="معالم إضافية (اختياري)" error={errors.landmark} className="md:col-span-2">
                {({ inputId }) => (
                  <Input id={inputId} value={landmark} onChange={(e) => setLandmark(e.target.value)} disabled={submitting} placeholder="مثال: قرب جامع، مقابل صيدلية..." />
                )}
              </FormField>
            </CardBody>
          </Card>

          <Card>
            <CardHeader><h2 className="font-semibold text-ink-900">طريقة الدفع</h2></CardHeader>
            <CardBody>
              <RadioGroup
                value={paymentMethod}
                onChange={(v) => setPaymentMethod(v as PaymentMethodInput)}
                options={[
                  { value: "cash_on_delivery", label: "الدفع عند الاستلام" },
                  { value: "zaincash", label: "زين كاش", hint: "ادفع إلكترونياً عبر محفظة زين كاش" },
                  { value: "kicard", label: "كي كارد", hint: "ادفع باستخدام بطاقة كي كارد" },
                ]}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader><h2 className="font-semibold text-ink-900">ملاحظات للتاجر (اختياري)</h2></CardHeader>
            <CardBody>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} disabled={submitting} />
            </CardBody>
          </Card>
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader><h2 className="font-semibold text-ink-900">ملخص الطلب</h2></CardHeader>
            <CardBody className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between"><span className="text-ink-600">عدد القطع</span><span>{itemCount}</span></div>
              <div className="flex justify-between"><span className="text-ink-600">المجموع الفرعي</span><span className="font-medium text-ink-900">{formatIQD(subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-ink-600">الشحن (تقديري)</span><span className="text-ink-500">يُحسب لاحقاً</span></div>
              <Button type="submit" size="lg" fullWidth loading={submitting} className="mt-4">تأكيد الطلب</Button>
              <p className="mt-2 text-center text-xs text-ink-500">بالضغط على "تأكيد الطلب" أنت توافق على شروط الاستخدام.</p>
            </CardBody>
          </Card>
        </aside>
      </form>
    </div>
  );
}
