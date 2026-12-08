import { z } from 'zod';

export const userRoleSchema = z.enum([
  'PROJECT_OWNER',
  'ADMIN',
  'DEVELOPER',
  'VIEWER',
]);

export const projectEnvironmentSchema = z.enum([
  'DEVELOPMENT',
  'TESTING',
  'PRODUCTION',
]);

export const severityLevelSchema = z.enum([
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
]);

export const issueStatusSchema = z.enum([
  'OPEN',
  'UNDER_INVESTIGATION',
  'RESOLVED',
  'REOPENED',
]);

export const canonicalTransactionRecordSchema = z.object({
  transaction_id: z.string().trim().min(1, 'transaction_id is required'),
  event_id: z.string().trim().min(1).optional(),
  service_name: z.string().trim().min(1, 'service_name is required'),
  event_type: z.string().trim().min(1, 'event_type is required'),
  status: z.string().trim().min(1, 'status is required'),
  amount: z.number().finite().optional(),
  currency: z.string().trim().min(1).max(10).optional(),
  timestamp: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: 'timestamp must be a valid ISO or parseable date string',
    }),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
