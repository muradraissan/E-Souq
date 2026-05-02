"use client";
import { Suspense, useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { normalizeIraqiPhone } from "@/lib/phone";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { adoptAccessToken } from "@/hooks/useAuth";

export default function MerchantLoginPage() {
  return (
    <Suspense fallback={null}>
      <MerchantLoginPageInner />
    </Suspense>
  );
}

function MerchantLoginPageInner() {
  const router = useRouter();
  const search = useSearchParams();
  const { push } = useToast();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const onSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setErrors({});
      setGeneralError(null);
      const canonical = normalizeIraqiPhone(phone);
      const newErrors: Record<string, string> = {};
      if (!canonical) newErrors.phone = "الرجاء إدخال رقم هاتف عراقي صحيح";
      if (password.length < 8) newErrors.password = "كلمة المرور ٨ أحرف على الأقل";
      if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        return;
      }
      setPending(true);
      try {
        const res = await fetch("/api/auth/merchant", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "login", phone: canonical, password }),
        });
        const body = await res.json();
        if (body.error) {
          if (body.error.code === "MERCHANT_001") {
            const status = body.error.details?.verification_status as string | undefined;
            const reason = body.error.details?.rejection_reason as string | undefined;
            const url = new URL("/merchant/login/pending", window.location.origin);
            if (status) url.searchParams.set("status", status);
            if (reason) url.searchParams.set("reason", reason);
            router.replace(url.pathname + url.search);
            return;
          }
          setGeneralError(body.error.message);
          return;
        }
        const access = body.data?.tokens?.access as string | undefined;
        if (access) adoptAccessToken(access, "merchant");
        push({ variant: "success", title: "تم تسجيل الدخول" });
        const next = search.get("from") || "/merchant/dashboard";
        router.replace(next);
      } catch (err) {
        setGeneralError(err instanceof Error ? err.message : "خطأ");
      } finally {
        setPending(false);
      }
    },
    [phone, password, push, router, search],
  );

  return (
    <div className="flex items-center justify-center min-h-screen p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <h1 className="text-xl font-bold text-ink-900">دخول التجار</h1>
          <p className="text-sm text-ink-600">سجل دخولك إلى لوحة إدارة متجرك</p>
        </CardHeader>
        <CardBody>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <FormField label="رقم الهاتف" error={errors.phone}>
              {() => (
                <PhoneInput
                  value={phone}
                  onChange={setPhone}
                  invalid={!!errors.phone}
                  autoFocus
                  disabled={pending}
                />
              )}
            </FormField>
            <FormField label="كلمة المرور" error={errors.password}>
              {({ inputId }) => (
                <Input
                  id={inputId}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  invalid={!!errors.password}
                  disabled={pending}
                  autoComplete="current-password"
                />
              )}
            </FormField>
            {generalError ? (
              <p className="text-sm text-error-600" role="alert">
                {generalError}
              </p>
            ) : null}
            <Button type="submit" loading={pending} fullWidth>
              تسجيل الدخول
            </Button>
            <p className="text-center text-sm text-ink-600">
              ليس لديك حساب تاجر؟{" "}
              <Link href="/merchant/register" className="text-brand-700 font-medium hover:text-brand-800">
                سجّل الآن
              </Link>
            </p>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
