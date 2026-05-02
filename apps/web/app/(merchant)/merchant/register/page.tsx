"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { normalizeIraqiPhone } from "@/lib/phone";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { Textarea } from "@/components/ui/Textarea";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";

interface FormState {
  phone: string;
  password: string;
  full_name: string;
  business_name: string;
  business_phone: string;
  business_address: string;
  national_id_number: string;
}

const initial: FormState = {
  phone: "",
  password: "",
  full_name: "",
  business_name: "",
  business_phone: "",
  business_address: "",
  national_id_number: "",
};

export default function MerchantRegisterPage() {
  const router = useRouter();
  const { push } = useToast();
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  const set = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  const onSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const newErrors: Record<string, string> = {};
      const canonicalPhone = normalizeIraqiPhone(form.phone);
      if (!canonicalPhone) newErrors.phone = "رقم هاتف غير صحيح";
      if (form.password.length < 8) newErrors.password = "كلمة المرور ٨ أحرف على الأقل";
      if (form.full_name.trim().length < 2) newErrors.full_name = "الرجاء إدخال الاسم الكامل";
      if (form.business_name.trim().length < 2) newErrors.business_name = "الرجاء إدخال اسم النشاط";
      const canonicalBizPhone = form.business_phone ? normalizeIraqiPhone(form.business_phone) : null;
      if (form.business_phone && !canonicalBizPhone) {
        newErrors.business_phone = "رقم هاتف النشاط غير صحيح";
      }
      if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        return;
      }
      setErrors({});
      setPending(true);
      try {
        const res = await fetch("/api/auth/merchant", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "register",
            phone: canonicalPhone,
            password: form.password,
            full_name: form.full_name.trim(),
            business_name: form.business_name.trim(),
            ...(canonicalBizPhone ? { business_phone: canonicalBizPhone } : {}),
            ...(form.business_address.trim() ? { business_address: form.business_address.trim() } : {}),
            ...(form.national_id_number.trim() ? { national_id_number: form.national_id_number.trim() } : {}),
          }),
        });
        const body = await res.json();
        if (body.error) {
          if (body.error.code === "VALIDATION_001" && body.error.details) {
            setErrors(body.error.details as Record<string, string>);
          } else if (body.error.code === "CONFLICT_001") {
            setErrors({ phone: "رقم الهاتف مستخدم مسبقاً" });
          } else {
            push({ variant: "error", title: body.error.message });
          }
          return;
        }
        push({
          variant: "success",
          title: "تم استلام طلبك",
          description: "سيتم مراجعة حسابك من قبل الإدارة قبل التفعيل.",
        });
        router.replace("/merchant/login/pending?status=pending");
      } catch (err) {
        push({ variant: "error", title: err instanceof Error ? err.message : "خطأ" });
      } finally {
        setPending(false);
      }
    },
    [form, push, router],
  );

  return (
    <div className="flex items-center justify-center min-h-screen p-4">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <h1 className="text-xl font-bold text-ink-900">تسجيل حساب تاجر جديد</h1>
          <p className="text-sm text-ink-600">
            بعد إكمال التسجيل، سيتم مراجعة طلبك من قبل الإدارة قبل تفعيل المتجر.
          </p>
        </CardHeader>
        <CardBody>
          <form onSubmit={onSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="الاسم الكامل" required error={errors.full_name} className="md:col-span-2">
              {({ inputId }) => (
                <Input id={inputId} value={form.full_name} onChange={(e) => set("full_name", e.target.value)} invalid={!!errors.full_name} disabled={pending} />
              )}
            </FormField>
            <FormField label="رقم الهاتف" required error={errors.phone}>
              {() => <PhoneInput value={form.phone} onChange={(v) => set("phone", v)} invalid={!!errors.phone} disabled={pending} />}
            </FormField>
            <FormField label="كلمة المرور" required error={errors.password} hint="٨ أحرف على الأقل">
              {({ inputId }) => (
                <Input id={inputId} type="password" value={form.password} onChange={(e) => set("password", e.target.value)} invalid={!!errors.password} disabled={pending} autoComplete="new-password" />
              )}
            </FormField>
            <FormField label="اسم النشاط التجاري" required error={errors.business_name} className="md:col-span-2">
              {({ inputId }) => (
                <Input id={inputId} value={form.business_name} onChange={(e) => set("business_name", e.target.value)} invalid={!!errors.business_name} disabled={pending} />
              )}
            </FormField>
            <FormField label="رقم هاتف النشاط (اختياري)" error={errors.business_phone}>
              {() => <PhoneInput value={form.business_phone} onChange={(v) => set("business_phone", v)} invalid={!!errors.business_phone} disabled={pending} />}
            </FormField>
            <FormField label="رقم البطاقة الوطنية (اختياري)" error={errors.national_id_number}>
              {({ inputId }) => (
                <Input id={inputId} value={form.national_id_number} onChange={(e) => set("national_id_number", e.target.value)} invalid={!!errors.national_id_number} disabled={pending} />
              )}
            </FormField>
            <FormField label="عنوان النشاط (اختياري)" error={errors.business_address} className="md:col-span-2">
              {({ inputId }) => (
                <Textarea id={inputId} value={form.business_address} onChange={(e) => set("business_address", e.target.value)} invalid={!!errors.business_address} disabled={pending} />
              )}
            </FormField>

            <div className="md:col-span-2 flex flex-col gap-2">
              <Button type="submit" loading={pending} fullWidth>
                إنشاء الحساب
              </Button>
              <p className="text-center text-sm text-ink-600">
                لديك حساب؟{" "}
                <Link href="/merchant/login" className="text-brand-700 font-medium hover:text-brand-800">
                  سجّل الدخول
                </Link>
              </p>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
