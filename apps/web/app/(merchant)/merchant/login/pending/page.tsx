"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Clock, XCircle } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

export default function MerchantPendingPage() {
  return (
    <Suspense fallback={null}>
      <MerchantPendingPageInner />
    </Suspense>
  );
}

function MerchantPendingPageInner() {
  const search = useSearchParams();
  const status = search.get("status") ?? "pending";
  const reason = search.get("reason");
  const isRejected = status === "rejected";

  return (
    <div className="flex items-center justify-center min-h-screen p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-3">
            {isRejected ? (
              <XCircle className="h-6 w-6 text-error-600" aria-hidden />
            ) : (
              <Clock className="h-6 w-6 text-warning-600" aria-hidden />
            )}
            <h1 className="text-xl font-bold text-ink-900">
              {isRejected ? "تم رفض طلب التسجيل" : "حسابك بانتظار التحقق"}
            </h1>
          </div>
        </CardHeader>
        <CardBody className="flex flex-col gap-4">
          {isRejected ? (
            <>
              <p className="text-sm text-ink-700">
                لم تتم الموافقة على طلبك لتسجيل متجر على سوق.
              </p>
              {reason ? (
                <div className="rounded-lg border border-error-500/30 bg-error-50 p-3">
                  <div className="text-xs font-medium text-error-700">سبب الرفض</div>
                  <div className="mt-1 text-sm text-ink-800 whitespace-pre-line">{reason}</div>
                </div>
              ) : null}
              <p className="text-sm text-ink-600">
                إذا كنت ترى أن هذا خطأ، يمكنك التواصل مع فريق الدعم.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-700">
                شكراً لتسجيلك في سوق. سيتم مراجعة طلبك من قبل فريق الإدارة عادةً
                خلال يوم عمل واحد. ستتمكن من تسجيل الدخول وإدارة متجرك بمجرد
                الموافقة على الحساب.
              </p>
              <p className="text-sm text-ink-600">
                لا حاجة لإعادة التسجيل — سنرسل إشعاراً برقم الهاتف الذي قمت
                بالتسجيل به فور الموافقة.
              </p>
            </>
          )}
          <div className="flex flex-col gap-2 pt-2">
            <Link href="/merchant/login" className="contents">
              <Button variant="secondary" fullWidth>
                العودة لشاشة تسجيل الدخول
              </Button>
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
