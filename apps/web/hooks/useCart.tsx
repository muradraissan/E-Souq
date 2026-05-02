"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  addToCart,
  clearCart as apiClearCart,
  fetchCart,
  removeCartItem,
  updateCartItem,
  type CartItem,
} from "@/lib/cart";
import { subscribeAuthState } from "@/lib/auth-state";

interface CartContextValue {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  addItem: (productId: string, quantity?: number) => Promise<void>;
  updateQty: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clear: () => Promise<void>;
}

const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Last-write-wins token. We bump it before every async op and check it on
  // resolve — late responses for stale optimistic states are dropped.
  const seqRef = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++seqRef.current;
    setLoading(true);
    try {
      const view = await fetchCart();
      if (seq === seqRef.current) {
        setItems(view.items);
        setError(null);
      }
    } catch (e) {
      if (seq === seqRef.current) {
        setError(e instanceof Error ? e.message : "تعذر تحميل السلة");
      }
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, []);

  // Initial load + re-fetch when auth state changes (post-OTP merge happens
  // server-side; we just need to pull the freshly-merged user cart).
  useEffect(() => {
    void refresh();
    return subscribeAuthState(() => {
      void refresh();
    });
  }, [refresh]);

  // Optimistic add — bump quantity locally, then call API. Roll back on error.
  const addItem = useCallback(async (productId: string, quantity = 1) => {
    setError(null);
    try {
      const { item } = await addToCart(productId, quantity);
      setItems((prev) => {
        const next = [...prev];
        const idx = next.findIndex((i) => i.id === item.id);
        if (idx >= 0) next[idx] = item;
        else next.push(item);
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إضافة المنتج");
      throw e;
    }
  }, []);

  const updateQty = useCallback(async (itemId: string, quantity: number) => {
    setError(null);
    const before = items;
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, quantity, line_total: i.live_price * quantity } : i)));
    try {
      const { item } = await updateCartItem(itemId, quantity);
      setItems((prev) => prev.map((i) => (i.id === item.id ? item : i)));
    } catch (e) {
      setItems(before); // rollback
      setError(e instanceof Error ? e.message : "تعذر تحديث الكمية");
      throw e;
    }
  }, [items]);

  const removeItem = useCallback(async (itemId: string) => {
    setError(null);
    const before = items;
    setItems((prev) => prev.filter((i) => i.id !== itemId));
    try {
      await removeCartItem(itemId);
    } catch (e) {
      setItems(before);
      setError(e instanceof Error ? e.message : "تعذر حذف المنتج");
      throw e;
    }
  }, [items]);

  const clear = useCallback(async () => {
    setError(null);
    const before = items;
    setItems([]);
    try {
      await apiClearCart();
    } catch (e) {
      setItems(before);
      setError(e instanceof Error ? e.message : "تعذر تفريغ السلة");
      throw e;
    }
  }, [items]);

  const itemCount = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items]);
  const subtotal = useMemo(() => items.reduce((sum, i) => sum + i.live_price * i.quantity, 0), [items]);

  const value = useMemo<CartContextValue>(() => ({
    items, itemCount, subtotal, loading, error,
    refresh, addItem, updateQty, removeItem, clear,
  }), [items, itemCount, subtotal, loading, error, refresh, addItem, updateQty, removeItem, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
