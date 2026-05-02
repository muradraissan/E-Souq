import Link from "next/link";
import { Package } from "lucide-react";
import type { CustomerProductDto } from "@/lib/customer-api";
import { PriceTag } from "./PriceTag";
import { StockIndicator } from "./StockIndicator";

export interface ProductCardProps {
  product: CustomerProductDto;
  /** Optional store slug — used to keep customer URLs in /stores/[slug]/products/[id] form */
  storeSlug?: string;
}

export function ProductCard({ product, storeSlug }: ProductCardProps) {
  const href = storeSlug
    ? `/stores/${storeSlug}/products/${product.id}`
    : `/products/${product.id}`;
  const img = product.images[0];
  return (
    <Link
      href={href}
      className="group flex flex-col overflow-hidden rounded-xl border border-ink-100 bg-white shadow-sm transition hover:shadow-md"
    >
      <div className="aspect-square w-full overflow-hidden bg-ink-100">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={product.name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-ink-400">
            <Package className="h-10 w-10" aria-hidden />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="font-medium text-ink-900 line-clamp-2">{product.name}</div>
        <div className="mt-auto flex items-end justify-between gap-2">
          <PriceTag price={product.price} compareAt={product.compare_at_price} />
          <StockIndicator stock={product.stock} className="text-xs" />
        </div>
      </div>
    </Link>
  );
}
