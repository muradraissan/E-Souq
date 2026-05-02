"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Upload, MoveLeft, MoveRight } from "lucide-react";
import {
  Button,
  Checkbox,
  FormField,
  Input,
  Select,
  Textarea,
} from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import {
  ProductCreateSchema,
  PRODUCT_LIMITS,
} from "@souq/shared";
import {
  fetchCategories,
  type CategoryDto,
  type ProductDto,
} from "@/lib/merchant-api";
import { ApiClientError } from "@/lib/api-client";
import { ERROR_CODES } from "@souq/shared";
import { formatIQD } from "@/lib/format";

export interface ProductFormValues {
  name: string;
  description: string;
  price: number;
  stock: number;
  categoryId: string;
  images: string[];
  isActive: boolean;
}

export interface ProductFormProps {
  initial?: ProductDto;
  /** Persist the form state. For "create", this should also handle image upload after returning the new product id. */
  onSubmit: (values: ProductFormValues, files: File[]) => Promise<void>;
  submitLabel: string;
  /**
   * Optional handler to upload images for an EXISTING product. When provided
   * (edit mode), pickImages immediately uploads; otherwise (create mode) files
   * are kept locally until first save.
   */
  onUploadExisting?: (files: File[]) => Promise<string[]>;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

export function ProductForm({ initial, onSubmit, submitLabel, onUploadExisting }: ProductFormProps) {
  const { push } = useToast();
  const [categories, setCategories] = useState<CategoryDto[]>([]);

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [price, setPrice] = useState<string>(initial?.price ? String(initial.price) : "");
  const [stock, setStock] = useState<string>(initial ? String(initial.stock) : "0");
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? "");
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void fetchCategories()
      .then((res) => setCategories(res.categories))
      .catch(() => undefined);
  }, []);

  const totalImages = images.length + pendingFiles.length;

  const handlePickFiles = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const list = e.target.files;
      if (!list || list.length === 0) return;

      const slots = PRODUCT_LIMITS.IMAGES_MAX - totalImages;
      const picked = Array.from(list).slice(0, slots);

      // Local validation: size + declared type. Server still magic-byte-sniffs.
      const localRejected: string[] = [];
      const accepted: File[] = [];
      for (const f of picked) {
        if (!ACCEPTED.includes(f.type)) {
          localRejected.push(`${f.name}: نوع غير مدعوم`);
          continue;
        }
        if (f.size > MAX_FILE_BYTES) {
          localRejected.push(`${f.name}: الحجم يتجاوز ٥ ميغابايت`);
          continue;
        }
        accepted.push(f);
      }
      if (localRejected.length > 0) {
        push({ variant: "warning", title: "بعض الصور رُفضت", description: localRejected.join("\n") });
      }
      if (accepted.length === 0) {
        e.target.value = "";
        return;
      }

      // Edit mode: upload immediately so URLs go into `images`.
      if (onUploadExisting) {
        setUploading(true);
        try {
          const urls = await onUploadExisting(accepted);
          setImages((prev) => [...prev, ...urls].slice(0, PRODUCT_LIMITS.IMAGES_MAX));
        } catch (err) {
          push({ variant: "error", title: err instanceof Error ? err.message : "فشل رفع الصور" });
        } finally {
          setUploading(false);
        }
      } else {
        // Create mode: keep file refs locally until first save returns an id.
        setPendingFiles((prev) => [...prev, ...accepted].slice(0, PRODUCT_LIMITS.IMAGES_MAX - images.length));
      }
      e.target.value = "";
    },
    [images.length, totalImages, onUploadExisting, push],
  );

  const removeImage = useCallback((idx: number) => {
    setImages((prev) => prev.filter((_, i) => i !== idx));
  }, []);
  const removePendingFile = useCallback((idx: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const moveImage = useCallback((idx: number, dir: -1 | 1) => {
    setImages((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      const a = next[idx];
      const b = next[target];
      if (a === undefined || b === undefined) return prev;
      next[idx] = b;
      next[target] = a;
      return next;
    });
  }, []);

  const onSubmitForm = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setErrors({});

      const values: ProductFormValues = {
        name: name.trim(),
        description: description.trim(),
        price: Number(price),
        stock: Number(stock),
        categoryId,
        images,
        isActive,
      };

      const parsed = ProductCreateSchema.safeParse({
        ...values,
        ...(values.description ? { description: values.description } : { description: undefined }),
      });
      if (!parsed.success) {
        const out: Record<string, string> = {};
        for (const i of parsed.error.issues) {
          const k = String(i.path[0] ?? "_");
          if (!out[k]) out[k] = i.message;
        }
        setErrors(out);
        return;
      }

      setSubmitting(true);
      try {
        await onSubmit(values, pendingFiles);
        setPendingFiles([]);
      } catch (err) {
        if (err instanceof ApiClientError) {
          if (err.error.code === ERROR_CODES.VALIDATION_001 && err.error.details) {
            setErrors(err.error.details as Record<string, string>);
          } else {
            push({ variant: "error", title: err.error.message });
          }
        } else {
          push({ variant: "error", title: err instanceof Error ? err.message : "خطأ" });
        }
      } finally {
        setSubmitting(false);
      }
    },
    [name, description, price, stock, categoryId, images, isActive, pendingFiles, onSubmit, push],
  );

  const previewSrcByPending = useMemo(() => {
    return pendingFiles.map((f) => URL.createObjectURL(f));
  }, [pendingFiles]);
  useEffect(() => {
    return () => {
      previewSrcByPending.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [previewSrcByPending]);

  return (
    <form onSubmit={onSubmitForm} className="flex flex-col gap-5">
      <FormField label="اسم المنتج" required error={errors.name}>
        {({ inputId }) => (
          <Input id={inputId} value={name} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} disabled={submitting} maxLength={PRODUCT_LIMITS.NAME_MAX} />
        )}
      </FormField>

      <FormField label="الوصف" hint="اختياري — حتى ٢٠٠٠ حرف" error={errors.description}>
        {({ inputId }) => (
          <Textarea id={inputId} value={description} onChange={(e) => setDescription(e.target.value)} invalid={!!errors.description} disabled={submitting} rows={5} maxLength={PRODUCT_LIMITS.DESC_MAX} />
        )}
      </FormField>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <FormField label="السعر (د.ع)" required error={errors.price} hint={`الحد الأدنى ${formatIQD(PRODUCT_LIMITS.PRICE_MIN)}`}>
          {({ inputId }) => (
            <Input id={inputId} type="number" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} invalid={!!errors.price} disabled={submitting} min={PRODUCT_LIMITS.PRICE_MIN} step={1} />
          )}
        </FormField>
        <FormField label="المخزون" required error={errors.stock}>
          {({ inputId }) => (
            <Input id={inputId} type="number" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} invalid={!!errors.stock} disabled={submitting} min={0} step={1} />
          )}
        </FormField>
      </div>

      <FormField label="الفئة" required error={errors.categoryId}>
        {({ inputId }) => (
          <Select id={inputId} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} invalid={!!errors.categoryId} disabled={submitting || categories.length === 0}>
            <option value="" disabled>اختر فئة...</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        )}
      </FormField>

      <FormField label={`الصور (حتى ${PRODUCT_LIMITS.IMAGES_MAX})`} hint="JPG / PNG / WebP — حتى ٥ ميغابايت لكل صورة" error={errors.images}>
        {() => (
          <div className="flex flex-col gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED.join(",")}
              multiple
              onChange={(e) => void handlePickFiles(e)}
              className="sr-only"
              id="product-images-picker"
            />
            <label
              htmlFor="product-images-picker"
              className="flex h-28 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-ink-200 bg-white text-ink-600 hover:border-brand-400 hover:text-brand-700"
            >
              <Upload className="h-5 w-5" aria-hidden />
              <span className="text-sm">{uploading ? "جارٍ الرفع..." : "اختر صوراً للرفع"}</span>
            </label>

            {(images.length > 0 || pendingFiles.length > 0) && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {images.map((url, idx) => (
                  <div key={url} className="relative aspect-square overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className="h-full w-full object-cover" />
                    <div className="absolute inset-x-0 bottom-0 flex justify-between bg-ink-900/60 p-1 text-white">
                      <button type="button" onClick={() => moveImage(idx, -1)} aria-label="تقديم" className="p-1 hover:text-brand-300">
                        <MoveRight className="h-3.5 w-3.5" aria-hidden />
                      </button>
                      <button type="button" onClick={() => moveImage(idx, 1)} aria-label="تأخير" className="p-1 hover:text-brand-300">
                        <MoveLeft className="h-3.5 w-3.5" aria-hidden />
                      </button>
                      <button type="button" onClick={() => removeImage(idx)} aria-label="حذف" className="p-1 hover:text-error-400">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                  </div>
                ))}
                {pendingFiles.map((f, idx) => (
                  <div key={f.name + idx} className="relative aspect-square overflow-hidden rounded-lg border border-warning-500/40 bg-warning-50/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={previewSrcByPending[idx]} alt="" className="h-full w-full object-cover" />
                    <div className="absolute top-1 start-1 rounded bg-warning-500 px-1.5 py-0.5 text-[10px] font-medium text-white">
                      بانتظار الرفع
                    </div>
                    <button
                      type="button"
                      onClick={() => removePendingFile(idx)}
                      aria-label="إزالة"
                      className="absolute end-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded bg-ink-900/70 text-white hover:bg-error-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </FormField>

      <Checkbox
        checked={isActive}
        onChange={(e) => setIsActive(e.target.checked)}
        label="ظاهر للعملاء بمجرد الحفظ"
        disabled={submitting}
      />

      <div className="flex justify-end gap-2">
        <Button type="submit" loading={submitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
