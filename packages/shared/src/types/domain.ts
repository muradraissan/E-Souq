import type {
  Audience,
  UserRole,
  VerificationStatus,
} from "../enums";

export interface UserDto {
  id: string;
  phone: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string; // ISO 8601 UTC
}

export interface MerchantDto {
  id: string;
  user_id: string;
  business_name: string;
  business_phone: string | null;
  business_address: string | null;
  verification_status: VerificationStatus;
  verified_at: string | null;
  rejection_reason: string | null;
}

export interface AuthTokens {
  access: string;
  refresh: string;
  // Audience helps the web shell route correctly after login
  audience: Audience;
  // Seconds until access token expiry — client uses this to schedule pre-emptive refresh
  access_expires_in: number;
}

export interface AuthLoginResponse {
  user: UserDto;
  merchant?: MerchantDto;
  tokens: AuthTokens;
}

export interface AuthMeResponse {
  user: UserDto;
  merchant?: MerchantDto;
}
