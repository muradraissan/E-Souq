"use client";
import { useRouter } from "next/navigation";
import { ProductForm, type ProductFormValues } from "@/components/merchant/ProductForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { createProduct, uploadProductImages } from "@/lib/merchant-api";

export default function NewProductPage() {
  const router = useRouter();
  const { push } = useToast();

  const onSubmit = async (values: ProductFormValues, files: File[]) => {
    // Two-step: create the product (so it has an id), then upload any pending
    // files. If the upload fails, the product still exists with no images —
    // the merchant can retry from the edit page.
    const created = await createProduct({
      name: values.name,
      ...(values.description ? { description: values.description } : {}),
      price: values.price,
      stock: values.stock,
      categoryId: values.categoryId,
      images: values.images,
      isActive: values.isActive,
    });
    if (files.length > 0) {
      try {
        await uploadProductImages(created.product.id, files);
      } catch (err) {
        push({
          variant: "warning",
          title: "تم إنشاء المنتج لكن فشل رفع الصور",
          description: err instanceof Error ? err.message : undefined,
        });
        router.push(`/merchant/products/${created.product.id}`);
        return;
      }
    }
    push({ variant: "success", title: "تم إنشاء المنتج" });
    router.push(`/merchant/products/${created.product.id}`);
  };

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold text-ink-900">إضافة منتج جديد</h1>
        <p className="text-sm text-ink-600">سيظهر المنتج في متجرك بعد الحفظ.</p>
      </header>
      <Card>
        <CardHeader>
          <h2 className="font-semibold text-ink-900">تفاصيل المنتج</h2>
        </CardHeader>
        <CardBody>
          <ProductForm onSubmit={onSubmit} submitLabel="إنشاء المنتج" />
        </CardBody>
      </Card>
    </div>
  );
}
