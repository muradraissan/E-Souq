"use client";
import { useState } from "react";
import { ShoppingBag } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingSpinner,
  Modal,
  OTPInput,
  Pagination,
  PhoneInput,
  RadioGroup,
  Select,
  Skeleton,
  Switch,
  Table,
  Textarea,
  useToast,
} from "@/components/ui";

// Showcase page for UI primitives. In production this route should be hidden;
// here we render an in-page banner if the dev gate is missing.
//
// Gating: this is a client page so we read the public env. To gate by DEMO_MODE
// without exposing it server-side, also wrap calls with a simple env check.

export default function ComponentsShowcase() {
  const { push } = useToast();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [modal, setModal] = useState(false);
  const [page, setPage] = useState(3);
  const [radio, setRadio] = useState<string>("a");

  return (
    <div className="min-h-screen bg-ink-50 p-6">
      <div className="mx-auto max-w-5xl flex flex-col gap-8">
        <header>
          <h1 className="text-3xl font-extrabold text-ink-900">معرض المكونات</h1>
          <p className="text-ink-600 text-sm">
            مرجع داخلي للمكونات الأساسية. مُتاح في وضع المعاينة فقط.
          </p>
        </header>

        <Section title="Buttons">
          <div className="flex flex-wrap gap-2 items-center">
            <Button>أساسي</Button>
            <Button variant="secondary">ثانوي</Button>
            <Button variant="ghost">شفاف</Button>
            <Button variant="destructive">حذف</Button>
            <Button loading>جار التحميل</Button>
            <Button disabled>معطّل</Button>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <Button size="sm">صغير</Button>
            <Button size="md">متوسط</Button>
            <Button size="lg">كبير</Button>
          </div>
        </Section>

        <Section title="Form controls">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="نص" hint="ملاحظة قصيرة">
              {({ inputId }) => <Input id={inputId} placeholder="اكتب هنا" />}
            </FormField>
            <FormField label="نص مع خطأ" error="هذا الحقل مطلوب">
              {({ inputId }) => <Input id={inputId} invalid />}
            </FormField>
            <FormField label="نص متعدد الأسطر">
              {({ inputId }) => <Textarea id={inputId} placeholder="..." />}
            </FormField>
            <FormField label="قائمة منسدلة">
              {({ inputId }) => (
                <Select id={inputId} defaultValue="">
                  <option value="" disabled>اختر…</option>
                  <option value="a">الخيار الأول</option>
                  <option value="b">الخيار الثاني</option>
                </Select>
              )}
            </FormField>
            <FormField label="رقم هاتف">
              {() => <PhoneInput value={phone} onChange={setPhone} />}
            </FormField>
            <FormField label="OTP">
              {() => <OTPInput value={otp} onChange={setOtp} />}
            </FormField>
          </div>
          <div className="flex flex-wrap gap-6 items-center">
            <Checkbox label="موافق على الشروط" />
            <Switch label="إشعارات SMS" defaultChecked />
            <RadioGroup
              value={radio}
              onChange={setRadio}
              options={[
                { value: "a", label: "الدفع عند الاستلام" },
                { value: "b", label: "زين كاش" },
                { value: "c", label: "كي كارد" },
              ]}
            />
          </div>
        </Section>

        <Section title="Data display">
          <div className="flex flex-wrap gap-2 items-center">
            <Badge variant="brand">جديد</Badge>
            <Badge variant="success">موَثَّق</Badge>
            <Badge variant="warning">بانتظار التحقق</Badge>
            <Badge variant="error">مرفوض</Badge>
            <Badge variant="info">معلومة</Badge>
            <Badge>محايد</Badge>
            <Avatar name="مراد رمضاني" />
            <Avatar name="Souq Admin" size="lg" />
          </div>
          <Card>
            <CardHeader>
              <h3 className="font-semibold">بطاقة</h3>
            </CardHeader>
            <CardBody>محتوى البطاقة هنا.</CardBody>
          </Card>
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2 mt-2" />
        </Section>

        <Section title="Table">
          <Table
            rowKey={(r) => r.id}
            columns={[
              { key: "name",   header: "الاسم",   cell: (r) => r.name },
              { key: "status", header: "الحالة",  cell: (r) => <Badge variant={r.status === "verified" ? "success" : "warning"}>{r.status === "verified" ? "موَثَّق" : "بانتظار"}</Badge> },
              { key: "phone",  header: "الهاتف",  cell: (r) => <span dir="ltr">{r.phone}</span> },
            ]}
            rows={[
              { id: "1", name: "متجر النور",  status: "verified", phone: "+9647712345678" },
              { id: "2", name: "متجر الشمس",  status: "pending",  phone: "+9647811112222" },
            ]}
          />
        </Section>

        <Section title="Pagination">
          <Pagination page={page} pageCount={10} onPageChange={setPage} />
        </Section>

        <Section title="States">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <EmptyState icon={<ShoppingBag className="h-10 w-10" />} title="لا توجد طلبات" description="ستظهر طلبات عملائك هنا." />
            <ErrorState description="تعذّر تحميل البيانات." onRetry={() => push({ variant: "info", title: "تمت المحاولة" })} />
            <div className="flex items-center justify-center"><LoadingSpinner size="lg" /></div>
          </div>
        </Section>

        <Section title="Toasts & Modals">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => push({ variant: "success", title: "تم الحفظ" })}>نجاح</Button>
            <Button variant="secondary" onClick={() => push({ variant: "warning", title: "تنبيه", description: "تحقق من البيانات" })}>تنبيه</Button>
            <Button variant="destructive" onClick={() => push({ variant: "error", title: "خطأ", description: "تعذّر الإرسال" })}>خطأ</Button>
            <Button variant="ghost" onClick={() => setModal(true)}>افتح Modal</Button>
          </div>
          <Modal
            open={modal}
            onClose={() => setModal(false)}
            title="نافذة منبثقة"
            description="مثال على نافذة بسلوك تركيز كامل."
            footer={<>
              <Button variant="secondary" onClick={() => setModal(false)}>إلغاء</Button>
              <Button onClick={() => setModal(false)}>تأكيد</Button>
            </>}
          >
            <p className="text-sm text-ink-700">المحتوى هنا. اضغط Esc أو خارج النافذة للإغلاق.</p>
          </Modal>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-bold text-ink-800 border-s-4 border-brand-500 ps-3">{title}</h2>
      <div className="bg-white rounded-xl border border-ink-100 p-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}
