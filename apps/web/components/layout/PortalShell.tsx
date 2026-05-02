import type { ReactNode } from "react";

export interface PortalShellProps {
  sidebar: ReactNode;
  topbar: ReactNode;
  children: ReactNode;
}

export function PortalShell({ sidebar, topbar, children }: PortalShellProps) {
  return (
    <div className="flex min-h-screen bg-ink-50">
      {sidebar}
      <div className="flex flex-1 flex-col min-w-0">
        {topbar}
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
