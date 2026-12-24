import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { MVP_DEFAULTS } from '@flowproof/shared';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:3000'),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (val) => val.startsWith('postgresql://') || val.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection string',
    ),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters long'),
  JWT_EXPIRES_IN: z.string().trim().min(1).default('7d'),
  UPLOAD_MAX_ZIP_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(MVP_DEFAULTS.MAX_ZIP_BYTES),
  UPLOAD_MAX_JSON_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(MVP_DEFAULTS.MAX_JSON_BYTES),
  UPLOAD_MAX_ARCHIVE_ENTRIES: z.coerce
    .number()
    .int()
    .positive()
    .default(MVP_DEFAULTS.MAX_ARCHIVE_ENTRIES),
  UPLOAD_MAX_DECOMPRESSED_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(MVP_DEFAULTS.MAX_DECOMPRESSED_BYTES),
}).superRefine((data, ctx) => {
  if (data.NODE_ENV === 'production') {
    const lowerSecret = data.JWT_SECRET.toLowerCase();
    if (
      lowerSecret.includes('replace-with') ||
      lowerSecret.includes('flowproof-local-dev-secret') ||
      lowerSecret.includes('changeme')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message:
          'JWT_SECRET must not use a development or example placeholder in production.',
      });
    }
  }
});

export type EnvConfig = z.infer<typeof envSchema>;

let cachedEnv: EnvConfig | null = null;

export function validateEnv(rawEnv: Record<string, string | undefined>): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}

export function getEnv(): EnvConfig {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
