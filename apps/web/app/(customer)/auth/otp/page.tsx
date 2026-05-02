"use client";
import { Suspense, useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { normalizeIraqiPhone } from "@/lib/phone";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { OTPInput } from "@/components/ui/OTPInput";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { adoptAccessToken } from "@/hooks/useAuth";

type Stage = "enter-phone" | "enter-code";

export default function OtpPage() {
  // useSearchParams must sit beneath a Suspense boundary; wrap the inner body.
  return (
    <Suspense fallback={null}>
      <OtpPageInner />
    </Suspense>
  );
}

function OtpPageInner() {
  const router = useRouter();
  const search = useSearchParams();
  const { push } = useToast();

  const [stage, setStage] = useState<Stage>("enter-phone");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [demoCode, setDemoCode] = useState<string | null>(null);

  const sendOtp = useCallback(async () => {
    setPhoneError(null);
    const canonical = normalizeIraqiPhone(phone);
    if (!canonical) {
      setPhoneError("الرجاء إدخال رقم هاتف عراقي صحيح");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/auth/customer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "send", phone: canonical }),
      });
      const body = await res.json();
      if (body.error) {
        setPhoneError(body.error.message);
        return;
      }
      setStage("enter-code");
      if (body.data?.demo_code) {
        setDemoCode(body.data.demo_code as string);
        push({
          variant: "info",
          title: "وضع المعاينة",
          description: `رمز التحقق: ${body.data.demo_code}`,
          durationMs: 10000,
        });
      } else {
        push({ variant: "success", title: "تم إرسال الرمز" });
      }
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : "فشل الإرسال");
    } finally {
      setPending(false);
    }
  }, [phone, push]);

  const verifyOtp = useCallback(
    async (codeToVerify: string) => {
      setCodeError(null);
      setPending(true);
      try {
        const res = await fetch("/api/auth/customer", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "verify", phone, code: codeToVerify }),
        });
        const body = await res.json();
        if (body.error) {
          setCodeError(body.error.message);
          return;
        }
        const access = body.data?.tokens?.access as string | undefined;
        if (access) adoptAccessToken(access, "customer");
        push({ variant: "success", title: "تم التحقق بنجاح" });
        const next = search.get("from") || "/";
        router.replace(next);
      } catch (err) {
        setCodeError(err instanceof Error ? err.message : "تعذّر التحقق");
      } finally {
        setPending(false);
      }
    },
    [phone, push, router, search],
  );

  return (
    <div className="flex items-center justify-center min-h-[80vh] p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <h1 className="text-xl font-bold text-ink-900">تسجيل الدخول</h1>
          <p className="text-sm text-ink-600">
            {stage === "enter-phone"
              ? "أدخل رقم هاتفك لاستلام رمز التحقق"
              : `أرسلنا رمزاً مكوناً من 6 أرقام إلى ${phone}`}
          </p>
        </CardHeader>
        <CardBody>
          {stage === "enter-phone" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendOtp();
              }}
              className="flex flex-col gap-4"
            >
              <FormField
                label="رقم الهاتف"
                error={phoneError}
                htmlFor="phone-input"
              >
                {() => (
                  <PhoneInput
                    id="phone-input"
                    value={phone}
                    onChange={setPhone}
                    invalid={!!phoneError}
                    autoFocus
                    disabled={pending}
                  />
                )}
              </FormField>
              <Button type="submit" loading={pending} fullWidth>
                إرسال رمز التحقق
                <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
              </Button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void verifyOtp(code);
              }}
              className="flex flex-col gap-4"
            >
              <FormField label="رمز التحقق" error={codeError}>
                {() => (
                  <OTPInput
                    value={code}
                    onChange={setCode}
                    onComplete={(c) => void verifyOtp(c)}
                    invalid={!!codeError}
                    autoFocus
                    disabled={pending}
                  />
                )}
              </FormField>
              {demoCode ? (
                <p className="text-xs text-info-700">
                  وضع المعاينة — الرمز: <span className="font-mono font-bold">{demoCode}</span>
                </p>
              ) : null}
              <div className="flex flex-col gap-2">
                <Button type="submit" loading={pending} disabled={code.length !== 6} fullWidth>
                  تحقق
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setStage("enter-phone");
                    setCode("");
                    setCodeError(null);
                    setDemoCode(null);
                  }}
                >
                  تعديل رقم الهاتف
                </Button>
              </div>
            </form>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
