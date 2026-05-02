import { z } from "zod";

// Zod-parsed env. Fails fast on boot if anything is missing or malformed.
// JWT secrets MUST be ≥ 32 chars per Murad standard.

const SecretSchema = z.string().min(32, "JWT secret must be at least 32 characters");

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z.string().url(),

  JWT_CUSTOMER_SECRET: SecretSchema,
  JWT_MERCHANT_SECRET: SecretSchema,
  JWT_ADMIN_SECRET: SecretSchema,

  JWT_CUSTOMER_ACCESS_TTL: z.coerce.number().int().positive().default(60 * 60 * 24 * 7),
  JWT_CUSTOMER_REFRESH_TTL: z.coerce.number().int().positive().default(60 * 60 * 24 * 30),
  JWT_MERCHANT_ACCESS_TTL: z.coerce.number().int().positive().default(60 * 60),
  JWT_MERCHANT_REFRESH_TTL: z.coerce.number().int().positive().default(60 * 60 * 24 * 14),
  JWT_ADMIN_ACCESS_TTL: z.coerce.number().int().positive().default(60 * 30),
  JWT_ADMIN_REFRESH_TTL: z.coerce.number().int().positive().default(60 * 60 * 24 * 7),

  DEMO_MODE: z
    .union([z.literal("true"), z.literal("false")])
    .default("false")
    .transform((v) => v === "true"),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),

  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  API_PUBLIC_URL: z.string().url().default("http://localhost:4000"),
  UPLOAD_ROOT: z.string().default("uploads"),

  // Payment gateway secrets. Min 32 chars enforced — these sign HMACs that
  // gate state transitions on payment rows, so a short secret is a security
  // bug, not a config inconvenience. In dev these are placeholder strings;
  // in prod they are the real ZainCash / KiCard merchant secrets.
  ZAINCASH_SECRET: SecretSchema,
  KICARD_SECRET: SecretSchema,
  ZAINCASH_MERCHANT_ID: z.string().min(1).default("zc-demo-merchant"),
  KICARD_MERCHANT_ID: z.string().min(1).default("kc-demo-merchant"),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  const formatted = parsed.error.issues
    .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("\n");
  // eslint-disable-next-line no-console
  console.error(`Invalid environment configuration:\n${formatted}`);
  process.exit(1);
}

export const env = parsed.data;

// Production safety: DEMO_MODE must be off
if (env.NODE_ENV === "production" && env.DEMO_MODE) {
  // eslint-disable-next-line no-console
  console.error("DEMO_MODE must be false in production");
  process.exit(1);
}

// Cross-secret distinctness: enforce no two audiences share the same secret
const secrets = new Set([env.JWT_CUSTOMER_SECRET, env.JWT_MERCHANT_SECRET, env.JWT_ADMIN_SECRET]);
if (secrets.size !== 3) {
  // eslint-disable-next-line no-console
  console.error("JWT_CUSTOMER_SECRET, JWT_MERCHANT_SECRET, JWT_ADMIN_SECRET must all differ");
  process.exit(1);
}

// Payment secrets must also differ from JWT secrets so a leak of one doesn't
// compromise both audiences.
const allSecrets = new Set([
  env.JWT_CUSTOMER_SECRET, env.JWT_MERCHANT_SECRET, env.JWT_ADMIN_SECRET,
  env.ZAINCASH_SECRET, env.KICARD_SECRET,
]);
if (allSecrets.size !== 5) {
  // eslint-disable-next-line no-console
  console.error("ZAINCASH_SECRET and KICARD_SECRET must differ from each other and from JWT secrets");
  process.exit(1);
}
