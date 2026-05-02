"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, AlertCircle, Clock } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { fetchPaymentStatus, type PaymentStatusDto } from "@/lib/customer-api";

const MAX_POLLS = 10;
const POLL_INTERVAL_MS = 1000;

interface QueuedPayment {
  order_number: string;
  gateway_ref_id: string;
  redirect_url: string;
}
interface PaymentQueue {
  remaining: QueuedPayment[];
  all_order_numbers: string[];
  guest_phone?: string;
}

export default function PaymentReturnPage({ params }: { params: { gatewayRefId: string } }) {
  const ref = params.gatewayRefId;
  const router = useRouter();
  const [status, setStatus] = useState<PaymentStatusDto | null>(null);
  const [pollCount, setPollCount] = useState(0);
  const [exhausted, setExhausted] = useState(false);
  // Race-guard: stop polling once the component unmounts.
  const cancelled = useRef(false);

  useEffect(() => {
    cancelled.current = false;
    let count = 0;
    const tick = async (): Promise<void> => {
      if (cancelled.current) return;
      count += 1;
      setPollCount(count);
      try {
        const s = await fetchPaymentStatus(ref);
        if (cancelled.current) return;
        setStatus(s);
        // Terminal states stop the loop.
        if (s.payment_status !== "pending") {
          handleTerminal(s);
          return;
        }
      } catch {
        // Transient errors don't kill the loop — try again next tick.
      }
      if (count >= MAX_POLLS) {
        setExhausted(true);
        return;
      }
      setTimeout(() => void tick(), POLL_INTERVAL_MS);
    };
    void tick();
    return () => {
      cancelled.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);

  function handleTerminal(s: PaymentStatusDto): void {
    if (s.payment_status === "paid") {
      // Walk the queue if any remaining electronic payments are pending.
      const raw = sessionStorage.getItem("souq_payment_queue");
      if (raw) {
        try {
          const q = JSON.parse(raw) as PaymentQueue;
          if (q.remaining.length > 0) {
            const [next, ...rest] = q.remaining;
            if (next) {
              sessionStorage.setItem(
                "souq_payment_queue",
                JSON.stringify({ ...q, remaining: rest }),
              );
              window.location.href = next.redirect_url;
              return;
            }
          }
          // Last (or only) payment done — go to confirmation.
          sessionStorage.removeItem("souq_payment_queue");
          const orderNumber = q.all_order_numbers[0] ?? s.order_number ?? "";
          const params = new URLSearchParams();
          params.set("count", String(q.all_order_numbers.length));
          params.set("paid", "1");
          if (q.guest_phone) params.set("phone", q.guest_phone);
          router.replace(`/checkout/confirmation/${encodeURIComponent(orderNumber)}?${params.toString()}`);
          return;
        } catch {
          // queue parse failed — fall through to single-payment confirmation
        }
      }
      // Single-payment path — go straight to confirmation.
      if (s.payable_type === "subscription") {
        router.replace("/merchant/subscription/return?status=paid");
        return;
      }
      const params = new URLSearchParams();
      params.set("paid", "1");
      router.replace(`/checkout/confirmation/${encodeURIComponent(s.order_number ?? "")}?${params.toString()}`);
      return;
    }
    if (s.payment_status === "failed") {
      sessionStorage.removeItem("souq_payment_queue");
      router.replace("/checkout?error=payment_failed");
      return;
    }
  }

  // Visual states ────────────────────────────────────────────────────────
  if (status?.payment_status === "paid") {
    return <Centered><LoadingSpinner size="lg" /><p className="mt-4 text-ink-700">جاري التحويل...</p></Centered>;
  }
  if (status?.payment_status === "failed") {
    return (
      <Centered>
        <Icon variant="error"><AlertCircle className="h-10 w-10" /></Icon>
        <h1 className="text-xl font-bold text-ink-900">تعذر إتمام الدفع</h1>
        <p className="text-sm text-ink-700">يمكنك إعادة المحاولة من صفحة الدفع.</p>
        <Link href="/checkout" className="contents"><Button>العودة للدفع</Button></Link>
      </Centered>
    );
  }
  if (exhausted) {
    return (
      <Centered>
        <Icon variant="warning"><Clock className="h-10 w-10" /></Icon>
        <h1 className="text-xl font-bold text-ink-900">الدفع قيد المعالجة</h1>
        <p className="text-sm text-ink-700 max-w-sm">سنرسل لك إشعاراً فور تأكيد الدفع. يمكنك متابعة الطلب من صفحة طلباتك.</p>
        <Link href="/orders" className="contents"><Button variant="secondary">عرض طلباتي</Button></Link>
      </Centered>
    );
  }
  return (
    <Centered>
      <LoadingSpinner size="lg" />
      <h1 className="text-xl font-bold text-ink-900">جاري التحقق من الدفع...</h1>
      <p className="text-sm text-ink-500">المحاولة {pollCount} من {MAX_POLLS}</p>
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

function Icon({ children, variant }: { children: React.ReactNode; variant: "error" | "warning" | "success" }) {
  const cls =
    variant === "error" ? "bg-error-50 text-error-700"
    : variant === "warning" ? "bg-warning-50 text-warning-700"
    : "bg-success-50 text-success-700";
  return <span className={`rounded-full p-4 ${cls}`}>{children}</span>;
}
