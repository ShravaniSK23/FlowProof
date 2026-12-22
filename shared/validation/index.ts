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

export const logicalServiceRoleSchema = z.enum([
  'payment',
  'order',
  'ledger',
  'webhook',
]);

export const serviceMappingsSchema = z.record(
  z.string().trim().min(1),
  logicalServiceRoleSchema,
);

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
  serviceMappings: serviceMappingsSchema.optional(),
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

export const ruleConditionTypeSchema = z.enum([
  'PREDEFINED',
  'REQUIRED',
  'UNIQUE',
  'COMPARE',
  'SEQUENCE_DELAY',
]);

export const ruleOperatorSchema = z.enum([
  'EQUALS',
  'NOT_EQUALS',
  'GREATER_THAN',
  'LESS_THAN',
  'REQUIRED',
  'UNIQUE',
]);

export const issueCategorySchema = z.enum([
  'DUPLICATE_LEDGER_ENTRY',
  'MISSING_LEDGER_RECORD',
  'AMOUNT_MISMATCH',
  'STATUS_INCONSISTENCY',
  'MISSING_ORDER',
  'DUPLICATE_WEBHOOK',
  'UNEXPECTED_SEQUENCE',
  'DELAYED_EVENT',
  'REFUND_INCONSISTENCY',
  'CUSTOM_RULE_VIOLATION',
]);

export const createIntegrityRuleSchema = z
  .object({
    name: z.string().trim().min(2, 'Rule name is required').max(120),
    description: z.string().trim().max(500).optional(),
    category: issueCategorySchema.default('CUSTOM_RULE_VIOLATION'),
    conditionType: z
      .enum(['REQUIRED', 'UNIQUE', 'COMPARE', 'SEQUENCE_DELAY'])
      .default('COMPARE'),
    enabled: z.boolean().default(true),
    severity: severityLevelSchema.default('HIGH'),
    sourceService: z.string().trim().min(1, 'Source service is required').max(80),
    targetService: z.string().trim().max(80).optional(),
    sourceField: z.string().trim().max(80).optional(),
    targetField: z.string().trim().max(80).optional(),
    operator: ruleOperatorSchema.default('EQUALS'),
    thresholdSeconds: z.coerce.number().int().min(1).max(86400).optional(),
    expectedBehavior: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.conditionType === 'COMPARE') {
      if (!data.targetService) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['targetService'],
          message: 'Target service is required for comparison rules.',
        });
      }
      if (!data.sourceField || !data.targetField) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sourceField'],
          message: 'Source and target fields are required for comparison rules.',
        });
      }
    }
    if (data.conditionType === 'SEQUENCE_DELAY' && !data.targetService) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetService'],
        message: 'Target service is required for sequence/delay rules.',
      });
    }
  });

export const updateIntegrityRuleSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    enabled: z.boolean().optional(),
    severity: severityLevelSchema.optional(),
    sourceService: z.string().trim().min(1).max(80).optional(),
    targetService: z.string().trim().min(1).max(80).nullable().optional(),
    sourceField: z.string().trim().min(1).max(80).nullable().optional(),
    targetField: z.string().trim().min(1).max(80).nullable().optional(),
    operator: ruleOperatorSchema.optional(),
    thresholdSeconds: z.coerce.number().int().min(1).max(86400).nullable().optional(),
    expectedBehavior: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a rule.',
  });

export const runAnalysisRequestSchema = z.object({
  datasetId: z.string().uuid('datasetId must be a valid UUID'),
  ruleIds: z.array(z.string().uuid()).optional(),
});

export const simulationScenarioKeySchema = z.enum([
  'DUPLICATE_WEBHOOK',
  'DUPLICATE_TRANSACTION_REQUEST',
  'MISSING_EVENT',
  'DELAYED_EVENT',
  'AMOUNT_MISMATCH',
  'SERVICE_FAILURE',
  'CONCURRENT_REQUESTS',
  'OUT_OF_ORDER_EVENTS',
]);

export const runSimulationItemSchema = z.object({
  scenarioKey: simulationScenarioKeySchema,
  targetService: z.string().trim().min(1).max(80).optional(),
  transactionId: z.string().trim().min(1).max(120).optional(),
  delaySeconds: z.coerce.number().int().min(1).max(86400).optional(),
  mutatedAmount: z.coerce.number().finite().positive().optional(),
  expectedBehavior: z.string().trim().max(500).optional(),
});

export const runSimulationRequestSchema = z.object({
  datasetId: z.string().uuid('datasetId must be a valid UUID'),
  scenarios: z
    .array(runSimulationItemSchema)
    .min(1, 'Select at least one failure scenario')
    .max(8),
});

export const issuesListQuerySchema = paginationQuerySchema.extend({
  severity: severityLevelSchema.optional(),
  status: issueStatusSchema.optional(),
  category: issueCategorySchema.optional(),
  analysisRunId: z.string().uuid().optional(),
  datasetId: z.string().uuid().optional(),
  transactionId: z.string().trim().min(1).optional(),
});

export const updateIssueStatusSchema = z.object({
  status: issueStatusSchema,
  comment: z.string().trim().max(1000).optional(),
});

export const createInvestigationNoteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Note content is required')
    .max(4000, 'Note content must be at most 4000 characters'),
});

export const updateInvestigationNoteSchema = createInvestigationNoteSchema;

export const auditLogQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().min(1).max(80).optional(),
  targetType: z.string().trim().min(1).max(40).optional(),
});

export const reportDownloadQuerySchema = z.object({
  format: z.enum(['pdf', 'csv']).default('pdf'),
  type: z.enum(['analysis', 'simulation']).default('analysis'),
});

export const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function normalizeSemver(raw: string): string {
  return raw.trim().replace(/^v(?=\d)/i, '');
}

export const semanticVersionSchema = z
  .string()
  .trim()
  .transform(normalizeSemver)
  .refine((val) => val.length <= 64 && SEMVER_REGEX.test(val), {
    message:
      'Version number must follow semantic versioning (e.g., 1.0.0 or 1.2.0-rc.1).',
  });

export const createProjectVersionSchema = z.object({
  versionNumber: semanticVersionSchema,
  releaseTitle: z.string().trim().max(160).optional(),
  releaseNotes: z.string().trim().max(4000).optional(),
  releaseTag: z.string().trim().max(40).optional(),
  releaseDetails: z.record(z.unknown()).optional(),
  parentVersionId: z.string().uuid('parentVersionId must be a valid UUID').optional(),
  datasetName: z.string().trim().max(120).optional(),
  allowUnmappedFields: z.boolean().optional(),
});

export const compareVersionsQuerySchema = z
  .object({
    baseVersionId: z.string().uuid('baseVersionId must be a valid UUID'),
    targetVersionId: z.string().uuid('targetVersionId must be a valid UUID'),
    baseRunId: z.string().uuid().optional(),
    targetRunId: z.string().uuid().optional(),
  })
  .refine((val) => val.baseVersionId !== val.targetVersionId, {
    message: 'Select two different project versions to compare.',
  });

export const analyzeVersionRequestSchema = z.object({
  ruleIds: z.array(z.string().uuid()).optional(),
});
