import type { MerchantDto, UserDto } from "@souq/shared";
import type { Merchant, User } from "@prisma/client";

export function userToDto(u: User): UserDto {
  return {
    id: u.id,
    phone: u.phone,
    email: u.email,
    full_name: u.fullName,
    role: u.role,
    is_active: u.isActive,
    created_at: u.createdAt.toISOString(),
  };
}

export function merchantToDto(m: Merchant): MerchantDto {
  return {
    id: m.id,
    user_id: m.userId,
    business_name: m.businessName,
    business_phone: m.businessPhone,
    business_address: m.businessAddress,
    verification_status: m.verificationStatus,
    verified_at: m.verifiedAt ? m.verifiedAt.toISOString() : null,
    rejection_reason: m.rejectionReason,
  };
}
