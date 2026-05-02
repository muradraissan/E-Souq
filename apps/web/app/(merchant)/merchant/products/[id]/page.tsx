"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProductForm, type ProductFormValues } from "@/components/merchant/ProductForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { useToast } from "@/components/ui/Toast";
import {
  getProduct,
  updateProduct,
  uploadProductImages,
  type ProductDto,
} from "@/lib/merchant-api";
import { ApiClientError } from "@/lib/api-client";
import { ERROR_CODES } from "@souq/shared";
import { ErrorState } from "@/components/ui/ErrorState";

interface PageProps {
  params: { id: string };
}

export default function EditProductPage({ params }: PageProps) {
  const { id } = params;
  const router = useRouter();
  const { push } = useToast();

  const [product, setProduct] = useState<ProductDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const res = await getProduct(id);
        if (!cancelled) setProduct(res.product);
      } catch (e) {
        if (e instanceof ApiClientError && e.error.code === ERROR_CODES.RESOURCE_001) {
          if (!cancelled) setNotFound(true);
        } else if (!cancelled) {
          push({ variant: "error", title: e instanceof Error ? e.message : "خطأ" });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, push]);

  const onSubmit = async (values: ProductFormValues) => {
    const updated = await updateProduct(id, {
      name: values.name,
      description: values.description,
      price: values.price,
      stock: values.stock,
      categoryId: values.categoryId,
      images: values.images,
      isActive: values.isActive,
    });
    setProduct(updated.product);
    push({ variant: "success", title: "تم حفظ التغييرات" });
  };

  const onUploadExisting = async (files: File[]): Promise<string[]> => {
    const res = await uploadProductImages(id, files);
    setProduct(res.product);
    return res.uploaded;
  };

  if (loading) return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>;
  if (notFound)
    return (
      <ErrorState
        title="المنتج غير موجود"
        description="ربما تم حذف المنتج أو لا يخصك."
        retryLabel="عودة للقائمة"
        onRetry={() => router.push("/merchant/products")}
      />
    );

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold text-ink-900">تعديل المنتج</h1>
        <p className="text-sm text-ink-600">{product?.name}</p>
      </header>
      <Card>
        <CardHeader>
          <h2 className="font-semibold text-ink-900">تفاصيل المنتج</h2>
        </CardHeader>
        <CardBody>
          {product ? (
            <ProductForm
              initial={product}
              onSubmit={onSubmit}
              submitLabel="حفظ التغييرات"
              onUploadExisting={onUploadExisting}
            />
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}
