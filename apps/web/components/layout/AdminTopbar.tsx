"use client";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAdminAuth } from "@/hooks/useAuth";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";

export function AdminTopbar() {
  const { user, logout } = useAdminAuth();
  const router = useRouter();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-ink-100 bg-white px-4">
      <span className="text-sm text-ink-500">لوحة الإدارة</span>
      <div className="flex items-center gap-3">
        <div className="hidden md:flex flex-col items-end leading-tight">
          <span className="text-sm font-medium text-ink-900">{user?.full_name}</span>
          <span className="text-xs text-ink-500">{user?.phone}</span>
        </div>
        <Avatar name={user?.full_name ?? user?.phone} size="sm" />
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            await logout();
            router.replace("/admin/login");
          }}
        >
          <LogOut className="h-4 w-4" aria-hidden />
          <span className="hidden md:inline">خروج</span>
        </Button>
      </div>
    </header>
  );
}
