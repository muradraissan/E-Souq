import Link from "next/link";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

export default function ComingSoonPage() {
  return (
    <div className="max-w-md mx-auto">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <Clock className="h-6 w-6 text-warning-600" aria-hidden />
            <h1 className="text-xl font-bold text-ink-900">قريباً</h1>
          </div>
        </CardHeader>
        <CardBody className="flex flex-col gap-3 text-sm text-ink-700">
          <p>
            بوابات الدفع المحلية (زين كاش، كي كارد) ستتفعل في المرحلة القادمة من بناء المنصة.
          </p>
          <p>
            للحصول على اشتراك تجريبي خلال هذه المرحلة، تواصل مع فريق الدعم وسنقوم بتفعيل اشتراكك يدوياً.
          </p>
          <Link href="/merchant/subscription" className="contents">
            <Button variant="secondary">عودة</Button>
          </Link>
        </CardBody>
      </Card>
    </div>
  );
}
