import { ulid } from "ulid";
import type { Audience, AuthTokens } from "@souq/shared";
import { signAccessToken, signRefreshToken } from "../../lib/jwt.js";

interface IssueArgs {
  audience: Audience;
  userId: string;
  data?: Record<string, string>;
}

export function issueTokens({ audience, userId, data }: IssueArgs): AuthTokens {
  const access = signAccessToken(audience, userId, data);
  const jti = ulid();
  const refresh = signRefreshToken(audience, userId, jti);
  return {
    access: access.token,
    refresh: refresh.token,
    audience,
    access_expires_in: access.expiresIn,
  };
}
