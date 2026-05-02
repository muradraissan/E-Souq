"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { useMerchantAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import {
  checkSlug,
  createStore,
  fetchStore,
  updateStore,
  type StoreDto,
} from "@/lib/merchant-api";
import { ApiClientError } from "@/lib/api-client";
import { ERROR_CODES, StoreCreateSchema, StoreUpdateSchema } from "@souq/shared";

export default function MerchantStorePage() {
  const router = useRouter();
  const { merchant, loading: authLoading } = useMerchantAuth();
  const { push } = useToast();

  const [store, setStore] = useState<StoreDto | null>(null);
  const [loading, setLoading] = useState(true);

  // Form state
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Slug availability state
  const [slugStatus, setSlugStatus] = useState<"idle" | "checking" | "available" | "taken" | "invalid">("idle");
  const slugDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate
  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const res = await fetchStore();
        if (!cancelled) {
          setStore(res.store);
          setName(res.store.name);
          setSlug(res.store.slug);
          setDescription(res.store.description ?? "");
          setIsActive(res.store.is_active);
        }
      } catch (e) {
        if (e instanceof ApiClientError && e.error.code === ERROR_CODES.RESOURCE_001) {
          if (!cancelled) setStore(null);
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
  }, [authLoading, push]);

  // Slug live availability check (debounced 500 ms). Skipped when the slug
  // is unchanged from the store we're editing.
  useEffect(() => {
    if (slugDebounce.current) clearTimeout(slugDebounce.current);
    if (!slug || slug.length < 3) {
      setSlugStatus("idle");
      return;
    }
    if (store && slug === store.slug) {
      setSlugStatus("available");
      return;
    }
    setSlugStatus("checking");
    slugDebounce.current = setTimeout(async () => {
      try {
        const res = await checkSlug(slug);
        setSlugStatus(res.available ? "available" : "taken");
      } catch (e) {
        if (e instanceof ApiClientError && e.error.code === ERROR_CODES.VALIDATION_001) {
          setSlugStatus("invalid");
        } else {
          setSlugStatus("idle");
        }
      }
    }, 500);
    return () => {
      if (slugDebounce.current) clearTimeout(slugDebounce.current);
    };
  }, [slug, store]);

  const onSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setErrors({});

      if (store) {
        // PATCH path
        const parsed = StoreUpdateSchema.safeParse({
          name,
          slug,
          description: description || null,
          isActive,
        });
        if (!parsed.success) {
          setErrors(zodIssues(parsed.error.issues));
          return;
        }
        setSubmitting(true);
        try {
          const res = await updateStore(parsed.data);
          setStore(res.store);
          push({ variant: "success", title: "تم تحديث المتجر" });
        } catch (e) {
          handleApiError(e, setErrors, push);
        } finally {
          setSubmitting(false);
        }
        return;
      }

      // POST path (create)
      const parsed = StoreCreateSchema.safeParse({
        name,
        slug,
        ...(description ? { description } : {}),
      });
      if (!parsed.success) {
        setErrors(zodIssues(parsed.error.issues));
        return;
      }
      setSubmitting(true);
      try {
        const res = await createStore(parsed.data);
        setStore(res.store);
        push({ variant: "success", title: "تم إنشاء المتجر" });
        router.refresh();
      } catch (e) {
        handleApiError(e, setErrors, push);
      } finally {
        setSubmitting(false);
      }
    },
    [name, slug, description, isActive, store, push, router],
  );

  if (authLoading || loading) {
    return (
      <div className="flex justify-center py-20">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const slugInvalidByCheck = slugStatus === "taken" || slugStatus === "invalid";
  const submitDisabled = submitting || slugInvalidByCheck || slugStatus === "checking";

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold text-ink-900">{store ? "بيانات المتجر" : "إنشاء المتجر"}</h1>
        <p className="text-sm text-ink-600">
          {store ? "حدّث معلومات متجرك العامة." : "ابدأ بإعداد متجرك ليظهر للعملاء بعد تفعيل الاشتراك."}
        </p>
      </header>

      <Card>
        <CardHeader>
          <h2 className="font-semibold text-ink-900">المعلومات الأساسية</h2>
        </CardHeader>
        <CardBody>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <FormField label="اسم المتجر" required error={errors.name}>
              {({ inputId }) => (
                <Input
                  id={inputId}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  invalid={!!errors.name}
                  disabled={submitting}
                />
              )}
            </FormField>

            <FormField
              label="الرابط (slug)"
              required
              error={errors.slug ?? (slugStatus === "taken" ? "الرابط مستخدم" : slugStatus === "invalid" ? "الرابط غير صالح" : undefined)}
              hint={!errors.slug && slugStatus !== "taken" ? "يستخدم في رابط المتجر العام، حروف لاتينية صغيرة وأرقام وشرطة فقط" : undefined}
            >
              {({ inputId }) => (
                <Input
                  id={inputId}
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase())}
                  invalid={!!errors.slug || slugInvalidByCheck}
                  disabled={submitting}
                  dir="ltr"
                  endSlot={
                    <span className="inline-flex h-4 w-4 items-center justify-center">
                      <SlugStatusIndicator status={slugStatus} />
                    </span>
                  }
                />
              )}
            </FormField>

            <FormField label="الوصف" error={errors.description}>
              {({ inputId }) => (
                <Textarea
                  id={inputId}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  invalid={!!errors.description}
                  disabled={submitting}
                  rows={4}
                />
              )}
            </FormField>

            {store ? (
              <Switch
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                label="ظاهر للعملاء"
                disabled={submitting}
              />
            ) : null}

            <div className="flex justify-end gap-2">
              <Button type="submit" disabled={submitDisabled} loading={submitting}>
                {store ? "حفظ التغييرات" : "إنشاء المتجر"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      {store ? (
        <Card>
          <CardHeader>
            <h2 className="font-semibold text-ink-900">الشعار والغلاف</h2>
            <p className="text-xs text-ink-500 mt-1">
              رفع الصور سيُفعَّل قريباً مع رفع صور المنتجات. حالياً يمكنك إدخال رابط الصورة يدوياً عبر تحديث المتجر.
            </p>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-ink-500 mb-1">الشعار</div>
                <div className="aspect-square rounded-lg border border-ink-200 bg-ink-50 flex items-center justify-center text-ink-400">
                  {store.logo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={store.logo_url} alt="logo" className="max-h-full max-w-full" />
                  ) : (
                    "لم يُرفع بعد"
                  )}
                </div>
              </div>
              <div>
                <div className="text-ink-500 mb-1">الغلاف</div>
                <div className="aspect-[3/1] rounded-lg border border-ink-200 bg-ink-50 flex items-center justify-center text-ink-400">
                  {store.banner_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={store.banner_url} alt="banner" className="max-h-full max-w-full" />
                  ) : (
                    "لم يُرفع بعد"
                  )}
                </div>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}

function SlugStatusIndicator({ status }: { status: "idle" | "checking" | "available" | "taken" | "invalid" }) {
  if (status === "checking") return <LoadingSpinner size="sm" />;
  if (status === "available") return <Check className="h-4 w-4 text-success-600" aria-label="متاح" />;
  if (status === "taken" || status === "invalid")
    return <X className="h-4 w-4 text-error-600" aria-label={status === "taken" ? "مستخدم" : "غير صالح"} />;
  return null;
}

function zodIssues(issues: { path: (string | number)[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const k = String(i.path[0] ?? "_");
    if (!out[k]) out[k] = i.message;
  }
  return out;
}

function handleApiError(
  e: unknown,
  setErrors: (e: Record<string, string>) => void,
  push: (t: { variant: "info" | "success" | "warning" | "error"; title: string; description?: string }) => string,
): void {
  if (e instanceof ApiClientError) {
    if (e.error.code === ERROR_CODES.VALIDATION_001 && e.error.details) {
      setErrors(e.error.details as Record<string, string>);
      return;
    }
    if (e.error.code === ERROR_CODES.SUBSCRIPTION_001) {
      // Banner already raised by api-client interceptor
      push({ variant: "error", title: "اشتراكك منتهي" });
      return;
    }
    push({ variant: "error", title: e.error.message });
    return;
  }
  push({ variant: "error", title: e instanceof Error ? e.message : "خطأ" });
}
