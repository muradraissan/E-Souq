"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Search, Trash2, Package } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingSpinner,
  Modal,
  Pagination,
  Select,
  Table,
  type TableColumn,
} from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import {
  deleteProduct,
  fetchCategories,
  listProducts,
  type CategoryDto,
  type ProductDto,
  type PageMeta,
} from "@/lib/merchant-api";
import { ApiClientError } from "@/lib/api-client";
import { ERROR_CODES } from "@souq/shared";
import { formatIQD } from "@/lib/format";

export default function MerchantProductsPage() {
  return (
    <Suspense fallback={null}>
      <ProductsPageInner />
    </Suspense>
  );
}

function ProductsPageInner() {
  const router = useRouter();
  const { push } = useToast();

  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [isActive, setIsActive] = useState<"" | "true" | "false">("");
  const [q, setQ] = useState("");

  const [products, setProducts] = useState<ProductDto[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<ProductDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Categories list (load once)
  useEffect(() => {
    void fetchCategories().then((res) => setCategories(res.categories)).catch(() => undefined);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listProducts({
        page,
        page_size: pageSize,
        ...(categoryId ? { category_id: categoryId } : {}),
        ...(isActive ? { is_active: isActive === "true" } : {}),
        ...(q ? { q } : {}),
      });
      setProducts(res.products);
      setMeta(res.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل المنتجات");
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, categoryId, isActive, q]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onDelete = useCallback(async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteProduct(pendingDelete.id);
      push({ variant: "success", title: "تم حذف المنتج" });
      setPendingDelete(null);
      void reload();
    } catch (e) {
      if (e instanceof ApiClientError && e.error.code === ERROR_CODES.SUBSCRIPTION_001) {
        push({ variant: "error", title: "اشتراكك منتهي" });
      } else {
        push({ variant: "error", title: e instanceof Error ? e.message : "خطأ" });
      }
    } finally {
      setDeleting(false);
    }
  }, [pendingDelete, reload, push]);

  const columns: TableColumn<ProductDto>[] = [
    {
      key: "name",
      header: "المنتج",
      cell: (p) => (
        <div className="flex items-center gap-3">
          {p.images[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.images[0]} alt="" className="h-10 w-10 rounded object-cover" />
          ) : (
            <span className="h-10 w-10 rounded bg-ink-100 flex items-center justify-center">
              <Package className="h-4 w-4 text-ink-400" aria-hidden />
            </span>
          )}
          <span className="font-medium text-ink-900">{p.name}</span>
        </div>
      ),
    },
    { key: "price", header: "السعر", cell: (p) => formatIQD(p.price), align: "end" },
    { key: "stock", header: "المخزون", cell: (p) => p.stock, align: "end" },
    {
      key: "is_active",
      header: "الحالة",
      cell: (p) => (
        <Badge variant={p.is_active ? "success" : "neutral"}>
          {p.is_active ? "ظاهر" : "مخفي"}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "—",
      mobileLabel: "الإجراءات",
      cell: (p) => (
        <div className="inline-flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => router.push(`/merchant/products/${p.id}`)} aria-label="تعديل">
            <Pencil className="h-4 w-4" aria-hidden />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPendingDelete(p)} aria-label="حذف">
            <Trash2 className="h-4 w-4 text-error-600" aria-hidden />
          </Button>
        </div>
      ),
      align: "end",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink-900">المنتجات</h1>
          <p className="text-sm text-ink-600">إدارة كاتالوج متجرك.</p>
        </div>
        <Link href="/merchant/products/new" className="contents">
          <Button>
            <Plus className="h-4 w-4" aria-hidden />
            إضافة منتج
          </Button>
        </Link>
      </header>

      <Card>
        <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2">
          <Input
            startSlot={<Search className="h-4 w-4" />}
            placeholder="ابحث بالاسم..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">كل الفئات</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <Select value={isActive} onChange={(e) => setIsActive(e.target.value as "" | "true" | "false")}>
            <option value="">كل الحالات</option>
            <option value="true">ظاهر</option>
            <option value="false">مخفي</option>
          </Select>
        </div>
      </Card>

      {loading ? (
        <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>
      ) : error ? (
        <ErrorState description={error} onRetry={() => void reload()} />
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title="لا توجد منتجات بعد"
          description="ابدأ بإضافة أول منتج لك."
          action={
            <Link href="/merchant/products/new" className="contents">
              <Button>إضافة منتج</Button>
            </Link>
          }
        />
      ) : (
        <>
          <Table rowKey={(p) => p.id} columns={columns} rows={products} />
          {meta ? (
            <div className="flex justify-center mt-2">
              <Pagination page={meta.page} pageCount={meta.total_pages} onPageChange={setPage} />
            </div>
          ) : null}
        </>
      )}

      <Modal
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title="حذف المنتج"
        description={pendingDelete ? `سيتم حذف "${pendingDelete.name}" من الكاتالوج.` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPendingDelete(null)} disabled={deleting}>
              إلغاء
            </Button>
            <Button variant="destructive" onClick={onDelete} loading={deleting}>
              حذف
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-700">
          المنتج سيختفي من المتجر فوراً. هذه العملية قابلة للتراجع من قبل الإدارة لكن لا يمكن للتاجر إعادتها بنفسه.
        </p>
      </Modal>
    </div>
  );
}
