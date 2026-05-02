"use client";
import { useAdminAuth } from "@/hooks/useAuth";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";

export default function AdminDashboardPage() {
  const { user, loading } = useAdminAuth();
  if (loading) {
    return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink-900">أهلاً، {user?.full_name}</h1>
      <Card>
        <CardHeader>
          <h2 className="font-semibold text-ink-900">لوحة الإدارة</h2>
        </CardHeader>
        <CardBody>
          <p className="text-sm text-ink-700">
            مراجعة التجار، الطلبات، الاشتراكات والمدفوعات ستتوفر خلال المرحلة السابعة من بناء المنصة.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
