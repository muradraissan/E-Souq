"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { AdminTopbar } from "@/components/layout/AdminTopbar";
import { PortalShell } from "@/components/layout/PortalShell";

const PUBLIC_PATHS = ["/admin/login"];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (PUBLIC_PATHS.includes(pathname)) {
    return <div className="min-h-screen bg-ink-50">{children}</div>;
  }
  return (
    <PortalShell sidebar={<AdminSidebar />} topbar={<AdminTopbar />}>
      {children}
    </PortalShell>
  );
}
