"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShieldCheck,
  ShoppingBag,
  CreditCard,
  Tag,
  FileText,
  Layers,
} from "lucide-react";
import { cn } from "@/lib/cn";

const NAV = [
  { href: "/admin/dashboard",    label: "اللوحة الرئيسية", Icon: LayoutDashboard },
  { href: "/admin/merchants",    label: "التجار",          Icon: ShieldCheck },
  { href: "/admin/orders",       label: "الطلبات",         Icon: ShoppingBag },
  { href: "/admin/subscriptions",label: "الاشتراكات",      Icon: CreditCard },
  { href: "/admin/categories",   label: "الفئات",          Icon: Tag },
  { href: "/admin/plans",        label: "الخطط",           Icon: Layers },
  { href: "/admin/audit-logs",   label: "سجل التدقيق",      Icon: FileText },
] as const;

export function AdminSidebar() {
  const pathname = usePathname();
  return (
    <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 border-s border-ink-100 bg-white">
      <div className="p-4 border-b border-ink-100">
        <Link href="/admin/dashboard" className="text-xl font-extrabold text-brand-700">
          سوق · الإدارة
        </Link>
      </div>
      <nav className="flex-1 p-2">
        <ul className="flex flex-col gap-1">
          {NAV.map(({ href, label, Icon }) => {
            const active = pathname === href || pathname.startsWith(href + "/");
            return (
              <li key={href}>
                <Link
                  href={href}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm",
                    active ? "bg-brand-50 text-brand-800 font-semibold" : "text-ink-700 hover:bg-ink-100",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
