import Link from "next/link";
import { Search, ShieldCheck, Truck, Package } from "lucide-react";
import {
  fetchCategories,
  fetchStores,
  type CategoryDto,
  type CustomerStoreDto,
} from "@/lib/customer-api";
import { StoreCard } from "@/components/customer/StoreCard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let stores: CustomerStoreDto[] = [];
  let categories: CategoryDto[] = [];
  try {
    const [s, c] = await Promise.all([fetchStores({ limit: 8 }), fetchCategories()]);
    stores = s.stores;
    categories = c.data.categories;
  } catch {
    // First-load resilience — render hero even if catalog fails
  }

  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="bg-gradient-to-b from-brand-50 to-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-4 px-4 py-12 text-center md:py-20">
          <h1 className="text-3xl font-extrabold text-ink-900 md:text-5xl">
            سوق إلكتروني عراقي للجميع
          </h1>
          <p className="max-w-2xl text-ink-700 md:text-lg">
            تسوّق من تجار محليين موثَّقين — توصيل لكل المحافظات، دفع عند الاستلام.
          </p>
          <form action="/products" className="mt-4 flex w-full max-w-xl items-center rounded-xl border border-ink-200 bg-white p-1 shadow-sm">
            <Search className="ms-3 h-5 w-5 text-ink-500" aria-hidden />
            <input
              type="search"
              name="q"
              placeholder="ابحث عن منتجات أو متاجر"
              className="ms-2 flex-1 bg-transparent px-1 py-2 outline-none placeholder:text-ink-400"
            />
            <button type="submit" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
              بحث
            </button>
          </form>
        </div>
      </section>

      {/* Categories */}
      {categories.length > 0 ? (
        <section className="mx-auto w-full max-w-7xl px-4 py-8">
          <h2 className="mb-4 text-xl font-bold text-ink-900">تسوّق حسب الفئة</h2>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/products?category_id=${c.id}`}
                className="inline-flex h-10 items-center rounded-full border border-ink-200 bg-white px-4 text-sm text-ink-800 hover:bg-ink-50"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Featured stores */}
      <section className="mx-auto w-full max-w-7xl px-4 py-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-ink-900">متاجر مميزة</h2>
          <Link href="/stores" className="text-sm font-medium text-brand-700 hover:text-brand-800">
            عرض الكل
          </Link>
        </div>
        {stores.length === 0 ? (
          <p className="text-sm text-ink-500">لا توجد متاجر متاحة حالياً.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stores.map((s) => (
              <StoreCard key={s.id} store={s} />
            ))}
          </div>
        )}
      </section>

      {/* How it works */}
      <section className="bg-ink-50">
        <div className="mx-auto max-w-7xl grid grid-cols-1 gap-6 px-4 py-12 md:grid-cols-3">
          <Step icon={<Package className="h-6 w-6" />} title="اختر منتجاتك" body="تصفح متاجر متعدّدة وأضف ما تحب إلى السلة." />
          <Step icon={<ShieldCheck className="h-6 w-6" />} title="ادفع بأمان" body="ادفع عند الاستلام — لا حاجة لبيانات بنكية." />
          <Step icon={<Truck className="h-6 w-6" />} title="استلم في بيتك" body="توصيل لكل المحافظات العراقية خلال ٢-٤ أيام." />
        </div>
      </section>
    </div>
  );
}

function Step({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-xl border border-ink-100 bg-white p-5">
      <span className="rounded-lg bg-brand-50 p-2 text-brand-700">{icon}</span>
      <h3 className="font-bold text-ink-900">{title}</h3>
      <p className="text-sm text-ink-700">{body}</p>
    </div>
  );
}
