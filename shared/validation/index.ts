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

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address')
    .max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const createProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Project name must be at least 2 characters')
    .max(120, 'Project name must be at most 120 characters'),
  description: z.string().trim().max(1000).optional(),
  environment: projectEnvironmentSchema.default('DEVELOPMENT'),
  workflow: z
    .array(z.string().trim().min(1).max(60))
    .min(1, 'Workflow must include at least one service')
    .max(20)
    .default(['Payment', 'Order', 'Ledger', 'Webhook']),
  currency: z.string().trim().toUpperCase().min(1).max(10).default('INR'),
  zipRetentionDays: z.coerce.number().int().min(0).max(3650).default(7),
  recordRetentionDays: z.coerce.number().int().min(1).max(3650).default(90),
});

export const updateProjectSchema = createProjectSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided for update' },
);

export const inviteMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please provide a valid member email address'),
  role: userRoleSchema.default('DEVELOPER'),
});

export const updateMemberRoleSchema = z.object({
  role: userRoleSchema,
});

export const uuidParamSchema = z.string().uuid('Invalid identifier format');

export const projectInfoFileSchema = z.object({
  name: z.string().trim().min(1, 'project_info.json requires a project name'),
  description: z.string().trim().optional(),
  environment: z
    .enum(['Development', 'Testing', 'Production', 'DEVELOPMENT', 'TESTING', 'PRODUCTION'])
    .optional(),
  workflow: z.union([z.array(z.string().trim().min(1)), z.string().trim().min(1)]).optional(),
  currency: z.string().trim().min(1).max(10).optional(),
});

export const fieldMappingFileSchema = z.record(
  z.string().trim().min(1),
  z.union([
    z.string().trim().min(1),
    z.record(z.string().trim().min(1), z.string().trim().min(1)),
  ]),
);

export const integrityRuleConfigFileSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, 'Rule name is required'),
  sourceService: z.string().trim().min(1).optional(),
  targetService: z.string().trim().min(1).optional(),
  sourceField: z.string().trim().min(1).optional(),
  targetField: z.string().trim().min(1).optional(),
  operator: z.string().trim().min(1).optional(),
  condition: z.string().trim().min(1).optional(),
  severity: z
    .enum(['Low', 'Medium', 'High', 'Critical', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
    .optional(),
  thresholdSeconds: z.number().nonnegative().optional(),
  expectedBehavior: z.string().trim().optional(),
});

export const integrityRulesFileSchema = z.union([
  z.array(integrityRuleConfigFileSchema),
  z.object({
    rules: z.array(integrityRuleConfigFileSchema),
  }),
]);

export const failureScenarioFileItemSchema = z.object({
  scenario: z.string().trim().min(1, 'Scenario name is required'),
  targetService: z.string().trim().min(1).optional(),
  transactionId: z.string().trim().min(1).optional(),
  parameters: z.record(z.unknown()).optional(),
  expectedBehavior: z.string().trim().optional(),
});

export const failureScenariosFileSchema = z.union([
  z.array(failureScenarioFileItemSchema),
  z.object({
    scenarios: z.array(failureScenarioFileItemSchema),
  }),
]);

export const canonicalFieldEnum = z.enum([
  'transaction_id',
  'event_id',
  'service_name',
  'event_type',
  'status',
  'amount',
  'currency',
  'timestamp',
]);

export const partialCanonicalFieldMapSchema = z
  .record(canonicalFieldEnum, z.string().trim().min(1))
  .default({});

export const serviceFieldMappingConfigSchema = z.object({
  serviceName: z.string().trim().min(1).max(80).optional(),
  fields: partialCanonicalFieldMapSchema,
});

export const datasetFieldMappingSchema = z.object({
  global: partialCanonicalFieldMapSchema.optional(),
  services: z.record(z.string().trim().min(1), serviceFieldMappingConfigSchema).optional(),
});

export const applyFieldMappingRequestSchema = z.object({
  mapping: datasetFieldMappingSchema.default({}),
  defaultCurrency: z.string().trim().toUpperCase().min(1).max(10).optional(),
});
