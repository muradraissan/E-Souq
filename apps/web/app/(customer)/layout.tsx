import type { ReactNode } from "react";
import { CustomerNavbar } from "@/components/layout/CustomerNavbar";
import { Footer } from "@/components/layout/Footer";
import { CartProvider } from "@/hooks/useCart";

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <CartProvider>
      <div className="flex min-h-screen flex-col">
        <CustomerNavbar />
        <main className="flex-1">{children}</main>
        <Footer />
      </div>
    </CartProvider>
  );
}
