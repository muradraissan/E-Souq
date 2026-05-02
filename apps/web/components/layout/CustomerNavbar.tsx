"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Search, ShoppingCart, User } from "lucide-react";
import { useCustomerAuth } from "@/hooks/useAuth";
import { useCart } from "@/hooks/useCart";
import { Avatar } from "@/components/ui/Avatar";

export function CustomerNavbar() {
  const { user } = useCustomerAuth();
  const { itemCount } = useCart();
  const router = useRouter();
  const [q, setQ] = useState("");

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/products?q=${encodeURIComponent(term)}` : "/products");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-ink-100 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
        <Link href="/" className="text-xl font-extrabold text-brand-700">
          سوق
        </Link>
        <form onSubmit={onSearch} className="flex-1 max-w-xl hidden md:block">
          <div className="flex h-10 items-center rounded-lg border border-ink-200 bg-white ps-3 pe-2 focus-within:ring-2 focus-within:ring-brand-500">
            <Search className="h-4 w-4 text-ink-500" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث عن منتجات أو متاجر"
              className="ms-2 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-400"
            />
          </div>
        </form>
        <Link
          href="/cart"
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-100"
          aria-label={`السلة${itemCount > 0 ? ` (${itemCount})` : ""}`}
        >
          <ShoppingCart className="h-5 w-5" />
          {itemCount > 0 ? (
            <span className="absolute -top-1 -end-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brand-600 px-1 text-[11px] font-bold text-white">
              {itemCount}
            </span>
          ) : null}
        </Link>
        {user ? (
          <Link href="/orders" className="inline-flex items-center gap-2 hover:opacity-80">
            <Avatar name={user.full_name ?? user.phone} size="sm" />
            <span className="hidden md:inline text-sm text-ink-800">حسابي</span>
          </Link>
        ) : (
          <Link
            href="/auth/otp"
            className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-medium text-brand-700 hover:bg-brand-50"
          >
            <User className="h-4 w-4" aria-hidden />
            تسجيل الدخول
          </Link>
        )}
      </div>
    </header>
  );
}
