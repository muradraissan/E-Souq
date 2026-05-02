"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { MerchantSidebar } from "@/components/layout/MerchantSidebar";
import { MerchantTopbar } from "@/components/layout/MerchantTopbar";
import { PortalShell } from "@/components/layout/PortalShell";
import { SubscriptionBanner } from "@/components/layout/SubscriptionBanner";

const PUBLIC_PATHS = ["/merchant/login", "/merchant/register", "/merchant/login/pending"];

export default function MerchantLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Public pages render plain (no shell). Authenticated pages get sidebar + topbar.
  if (PUBLIC_PATHS.includes(pathname)) {
    return <div className="min-h-screen bg-ink-50">{children}</div>;
  }
  return (
    <PortalShell sidebar={<MerchantSidebar />} topbar={<MerchantTopbar />}>
      <SubscriptionBanner />
      {children}
    </PortalShell>
  );
}
