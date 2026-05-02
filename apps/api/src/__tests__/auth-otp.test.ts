import { describe, expect, it, vi } from "vitest";
import type { User } from "@prisma/client";
import { resolveCustomerForOtp } from "../services/auth/customer-otp.service.js";
import { AppError } from "../lib/errors.js";

// Builds a mock prisma client that exposes only what the service touches.
// We pass a no-op verifyOtp so the in-memory OTP store isn't required.
function makeDeps(opts: {
  existingUser?: User | null;
  createdUser?: User;
}) {
  const findUnique = vi.fn().mockResolvedValue(opts.existingUser ?? null);
  const create = vi.fn().mockImplementation(async ({ data }: { data: Partial<User> }) => {
    return (
      opts.createdUser ?? ({
        id: "u_new",
        phone: data.phone ?? "+9647000000000",
        email: null,
        passwordHash: null,
        fullName: null,
        role: data.role ?? "customer",
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date("2026-01-01T00:00:00Z"),
        updatedAt: new Date("2026-01-01T00:00:00Z"),
      } as User)
    );
  });

  return {
    prisma: {
      user: { findUnique, create },
    } as unknown as Parameters<typeof resolveCustomerForOtp>[2]["prisma"],
    verifyOtp: vi.fn(),
    spies: { findUnique, create },
  };
}

function userOf(role: User["role"], overrides: Partial<User> = {}): User {
  return {
    id: "u_1",
    phone: "+9647712345678",
    email: null,
    passwordHash: null,
    fullName: null,
    role,
    isActive: true,
    lastLoginAt: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

describe("resolveCustomerForOtp", () => {
  it("rejects when the phone is registered as a merchant", async () => {
    const deps = makeDeps({ existingUser: userOf("merchant") });

    await expect(
      resolveCustomerForOtp("+9647712345678", "123456", {
        prisma: deps.prisma,
        verifyOtp: deps.verifyOtp,
      }),
    ).rejects.toMatchObject({
      code: "AUTH_004",
      message: "هذا الرقم مسجل كتاجر — استخدم تسجيل دخول التاجر",
    });

    // No user creation attempted
    expect(deps.spies.create).not.toHaveBeenCalled();
    // OTP was still verified before the role check
    expect(deps.verifyOtp).toHaveBeenCalledWith("+9647712345678", "123456");
  });

  it("rejects when the phone is registered as an admin", async () => {
    const deps = makeDeps({ existingUser: userOf("admin") });

    await expect(
      resolveCustomerForOtp("+9647700000000", "123456", {
        prisma: deps.prisma,
        verifyOtp: deps.verifyOtp,
      }),
    ).rejects.toBeInstanceOf(AppError);
    await expect(
      resolveCustomerForOtp("+9647700000000", "123456", {
        prisma: deps.prisma,
        verifyOtp: deps.verifyOtp,
      }),
    ).rejects.toMatchObject({ code: "AUTH_004" });

    expect(deps.spies.create).not.toHaveBeenCalled();
  });

  it("creates a new customer when the phone is unknown", async () => {
    const deps = makeDeps({ existingUser: null });

    const result = await resolveCustomerForOtp("+9647811112222", "654321", {
      prisma: deps.prisma,
      verifyOtp: deps.verifyOtp,
    });

    expect(result.created).toBe(true);
    expect(result.user.role).toBe("customer");
    expect(deps.spies.create).toHaveBeenCalledWith({
      data: { phone: "+9647811112222", role: "customer" },
    });
  });

  it("returns the existing customer without re-creating", async () => {
    const existing = userOf("customer", { id: "u_existing" });
    const deps = makeDeps({ existingUser: existing });

    const result = await resolveCustomerForOtp("+9647712345678", "123456", {
      prisma: deps.prisma,
      verifyOtp: deps.verifyOtp,
    });

    expect(result.created).toBe(false);
    expect(result.user.id).toBe("u_existing");
    expect(deps.spies.create).not.toHaveBeenCalled();
  });

  it("propagates AUTH_006 when OTP verification fails", async () => {
    const deps = makeDeps({ existingUser: userOf("customer") });
    deps.verifyOtp.mockImplementation(() => {
      throw new AppError("AUTH_006");
    });

    await expect(
      resolveCustomerForOtp("+9647712345678", "000000", {
        prisma: deps.prisma,
        verifyOtp: deps.verifyOtp,
      }),
    ).rejects.toMatchObject({ code: "AUTH_006" });

    // findUnique must not run before OTP is verified
    expect(deps.spies.findUnique).not.toHaveBeenCalled();
  });
});
