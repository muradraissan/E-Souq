"use client";

import { useCallback, useEffect, useState } from "react";
import type { Audience, MerchantDto, UserDto } from "@souq/shared";
import {
  clearAccessToken,
  setAccessToken,
  setActiveAudience,
  subscribeAuthState,
} from "@/lib/auth-state";

interface MeResponse {
  user: UserDto;
  merchant?: MerchantDto;
}

interface AuthState {
  user: UserDto | null;
  merchant: MerchantDto | null;
  loading: boolean;
  error: string | null;
}

const initial: AuthState = { user: null, merchant: null, loading: true, error: null };

function useAuthForAudience(audience: Audience): AuthState & { refetch: () => Promise<void>; logout: () => Promise<void> } {
  const [state, setState] = useState<AuthState>(initial);

  const refetch = useCallback(async (): Promise<void> => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (res.status === 401) {
        clearAccessToken();
        setState({ user: null, merchant: null, loading: false, error: null });
        return;
      }
      const body = await res.json();
      if (body.error || !body.data?.user) {
        setState({ user: null, merchant: null, loading: false, error: body.error?.message ?? null });
        return;
      }
      const me = body.data as MeResponse;
      // Filter: this hook only returns a user if their role matches its audience.
      const expectedRole = audience === "customer" ? "customer" : audience;
      if (me.user.role !== expectedRole) {
        setState({ user: null, merchant: null, loading: false, error: null });
        return;
      }
      setActiveAudience(audience);
      setState({
        user: me.user,
        merchant: me.merchant ?? null,
        loading: false,
        error: null,
      });
    } catch (err) {
      setState({ user: null, merchant: null, loading: false, error: err instanceof Error ? err.message : "unknown error" });
    }
  }, [audience]);

  const logout = useCallback(async (): Promise<void> => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    clearAccessToken();
    setActiveAudience(null);
    setState({ user: null, merchant: null, loading: false, error: null });
  }, []);

  useEffect(() => {
    void refetch();
    const unsub = subscribeAuthState(() => {
      // re-render on memory token changes (e.g. after a refresh)
    });
    return () => {
      unsub();
    };
  }, [refetch]);

  return { ...state, refetch, logout };
}

export const useCustomerAuth = () => useAuthForAudience("customer");
export const useMerchantAuth = () => useAuthForAudience("merchant");
export const useAdminAuth = () => useAuthForAudience("admin");

// Helper for login pages: store the access token returned by the server in memory.
export function adoptAccessToken(token: string, audience: Audience): void {
  setAccessToken(token);
  setActiveAudience(audience);
}
