import { z } from "zod";

const databaseUrlSchema = z
  .string()
  .min(1, "DATABASE_URL é obrigatória.")
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
        url.hostname.length > 0
      );
    } catch {
      return false;
    }
  }, "DATABASE_URL deve ser uma URL PostgreSQL válida.");

const supabaseUrlSchema = z.string().url().refine((value) => {
  try {
    const url = new URL(value);
    const secure = url.protocol === "https:";
    const localHttp =
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    return (
      (secure || localHttp) &&
      url.username.length === 0 &&
      url.password.length === 0 &&
      url.pathname === "/" &&
      url.search.length === 0 &&
      url.hash.length === 0
    );
  } catch {
    return false;
  }
}, "SUPABASE_URL deve ser HTTPS ou apontar para um host local.");

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: databaseUrlSchema,
  AUTH_JWT_SECRET: z.string().min(32),
  AUTH_JWT_ISSUER: z.string().min(1).default("paee-api"),
  AUTH_JWT_AUDIENCE: z.string().min(1).default("paee-client"),
  AUTH_JWT_EXPIRES_IN_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(86_400)
    .default(3_600),
  SUPABASE_URL: supabaseUrlSchema.optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_STORAGE_BUCKET: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9._-]{0,62}$/,
      "SUPABASE_STORAGE_BUCKET possui formato inválido.",
    )
    .default("paee-documentos"),
}).superRefine((values, context) => {
  if (Boolean(values.SUPABASE_URL) !== Boolean(values.SUPABASE_SERVICE_ROLE_KEY)) {
    context.addIssue({
      code: "custom",
      path: ["SUPABASE_URL"],
      message:
        "SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY devem ser configuradas juntas.",
    });
  }
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  return envSchema.parse(source);
}
