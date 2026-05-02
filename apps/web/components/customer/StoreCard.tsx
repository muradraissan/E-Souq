import Link from "next/link";
import { Store as StoreIcon } from "lucide-react";
import type { CustomerStoreDto } from "@/lib/customer-api";

export function StoreCard({ store }: { store: CustomerStoreDto }) {
  return (
    <Link
      href={`/stores/${store.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-ink-100 bg-white shadow-sm transition hover:shadow-md"
    >
      <div className="aspect-[3/1] w-full overflow-hidden bg-ink-100">
        {store.banner_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={store.banner_url} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02]" />
        ) : null}
      </div>
      <div className="flex items-center gap-3 p-3">
        <div className="-mt-7 h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 border-white bg-white shadow">
          {store.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logo_url} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-brand-50 text-brand-700">
              <StoreIcon className="h-5 w-5" aria-hidden />
            </span>
          )}
        </div>
        <div className="min-w-0">
          <div className="font-semibold text-ink-900 truncate">{store.name}</div>
          {store.description ? (
            <div className="text-xs text-ink-500 truncate">{store.description}</div>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
