import path from 'node:path';
import {
  failureScenariosFileSchema,
  fieldMappingFileSchema,
  integrityRulesFileSchema,
  MVP_DEFAULTS,
  projectInfoFileSchema,
  type SourceFileKind,
  type ValidationIssue,
} from '@flowproof/shared';
import { parseJsonBuffer } from './json-parser';

export interface InputJsonFile {
  filename: string;
  content: Buffer;
}

export interface ValidatedFileReport {
  filename: string;
  serviceName: string | null;
  fileKind: SourceFileKind;
  sizeBytes: number;
  recordCount: number;
  detectedFields: string[];
  validationStatus: 'VALID' | 'INVALID';
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  parsedData?: unknown;
}

export interface DatasetValidationResult {
  valid: boolean;
  totalRecords: number;
  files: ValidatedFileReport[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  projectInfo?: Record<string, unknown>;
  fieldMapping?: Record<string, unknown>;
}

export interface ValidateUploadedFilesOptions {
  uploadType: 'ZIP' | 'JSON';
  files: InputJsonFile[];
  maxRecordsPerDataset?: number;
  allowUnmappedFields?: boolean;
}

function classifyFile(filename: string): {
  kind: SourceFileKind;
  serviceName: string | null;
} {
  const base = path.posix.basename(filename.replace(/\\/g, '/')).toLowerCase();
  switch (base) {
    case 'project_info.json':
      return { kind: 'PROJECT_INFO', serviceName: null };
    case 'field_mapping.json':
      return { kind: 'FIELD_MAPPING', serviceName: null };
    case 'integrity_rules.json':
      return { kind: 'INTEGRITY_RULES', serviceName: null };
    case 'failure_scenarios.json':
      return { kind: 'FAILURE_SCENARIOS', serviceName: null };
    default: {
      const stem = base.replace(/\.json$/i, '');
      return { kind: 'DATASET', serviceName: stem || 'service' };
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resolveMappedFieldKey(
  fieldMapping: Record<string, unknown> | undefined,
  serviceName: string | null,
  canonicalField: string,
): string {
  if (!fieldMapping) {
    return canonicalField;
  }

  if (serviceName && isPlainObject(fieldMapping[serviceName])) {
    const serviceMap = fieldMapping[serviceName] as Record<string, unknown>;
    const mapped = serviceMap[canonicalField];
    if (typeof mapped === 'string' && mapped.trim().length > 0) {
      return mapped.trim();
    }
    // Also check reverse mapping ("sourceField": "canonicalField")
    for (const [src, target] of Object.entries(serviceMap)) {
      if (target === canonicalField && src.trim().length > 0) {
        return src.trim();
      }
    }
  }

  const direct = fieldMapping[canonicalField];
  if (typeof direct === 'string' && direct.trim().length > 0) {
    return direct.trim();
  }
  for (const [src, target] of Object.entries(fieldMapping)) {
    if (target === canonicalField && src.trim().length > 0) {
      return src.trim();
    }
  }

  return canonicalField;
}

function formatZodIssues(
  file: string,
  issues: Array<{ path: (string | number)[]; message: string }>,
): ValidationIssue[] {
  return issues.map((issue) => ({
    severity: 'error',
    code: 'SCHEMA_VALIDATION_ERROR',
    file,
    ...(issue.path.length > 0 ? { field: issue.path.join('.') } : {}),
    message:
      issue.path.length > 0
        ? `Invalid field "${issue.path.join('.')}" in "${file}": ${issue.message}`
        : `Invalid structure in "${file}": ${issue.message}`,
  }));
}

export function validateUploadedFiles(
  options: ValidateUploadedFilesOptions,
): DatasetValidationResult {
  const maxRecords =
    options.maxRecordsPerDataset ?? MVP_DEFAULTS.MAX_RECORDS_PER_DATASET;
  const allowUnmappedFields = options.allowUnmappedFields ?? false;

  const allErrors: ValidationIssue[] = [];
  const allWarnings: ValidationIssue[] = [];
  const fileReports: ValidatedFileReport[] = [];

  let projectInfo: Record<string, unknown> | undefined;
  let fieldMapping: Record<string, unknown> | undefined;
  let totalRecords = 0;

  // First pass: parse JSON syntax for every file
  const parsedEntries = options.files.map((file) => {
    const { kind, serviceName } = classifyFile(file.filename);
    const parsed = parseJsonBuffer(file.filename, file.content);
    return { file, kind, serviceName, parsed };
  });

  // Validate config files first so field_mapping.json is available when checking datasets
  for (const entry of parsedEntries) {
    if (entry.kind === 'FIELD_MAPPING' && entry.parsed.ok) {
      const checked = fieldMappingFileSchema.safeParse(entry.parsed.data);
      if (checked.success) {
        fieldMapping = checked.data;
      }
    }
  }

  let hasProjectInfo = false;
  let datasetFileCount = 0;

  for (const entry of parsedEntries) {
    const { file, kind, serviceName, parsed } = entry;
    const fileErrors: ValidationIssue[] = [];
    const fileWarnings: ValidationIssue[] = [];
    let recordCount = 0;
    const detectedFieldSet = new Set<string>();

    if (!parsed.ok) {
      fileErrors.push(parsed.error);
    } else if (kind === 'PROJECT_INFO') {
      hasProjectInfo = true;
      const checked = projectInfoFileSchema.safeParse(parsed.data);
      if (!checked.success) {
        fileErrors.push(...formatZodIssues(file.filename, checked.error.issues));
      } else {
        projectInfo = checked.data;
        Object.keys(checked.data).forEach((k) => detectedFieldSet.add(k));
      }
    } else if (kind === 'FIELD_MAPPING') {
      const checked = fieldMappingFileSchema.safeParse(parsed.data);
      if (!checked.success) {
        fileErrors.push(...formatZodIssues(file.filename, checked.error.issues));
      } else {
        Object.keys(checked.data).forEach((k) => detectedFieldSet.add(k));
      }
    } else if (kind === 'INTEGRITY_RULES') {
      const checked = integrityRulesFileSchema.safeParse(parsed.data);
      if (!checked.success) {
        fileErrors.push(...formatZodIssues(file.filename, checked.error.issues));
      } else {
        const rulesList = Array.isArray(checked.data)
          ? checked.data
          : checked.data.rules;
        recordCount = rulesList.length;
        const seenRuleIds = new Set<string>();
        rulesList.forEach((rule, idx) => {
          if (rule.id) {
            if (seenRuleIds.has(rule.id)) {
              fileErrors.push({
                severity: 'error',
                code: 'DUPLICATE_RULE_ID',
                file: file.filename,
                row: idx + 1,
                field: 'id',
                message: `Duplicate rule id "${rule.id}" in "${file.filename}" at item ${idx + 1}.`,
              });
            }
            seenRuleIds.add(rule.id);
          }
        });
      }
    } else if (kind === 'FAILURE_SCENARIOS') {
      const checked = failureScenariosFileSchema.safeParse(parsed.data);
      if (!checked.success) {
        fileErrors.push(...formatZodIssues(file.filename, checked.error.issues));
      } else {
        const scenarios = Array.isArray(checked.data)
          ? checked.data
          : checked.data.scenarios;
        recordCount = scenarios.length;
      }
    } else {
      datasetFileCount += 1;
      if (!Array.isArray(parsed.data)) {
        fileErrors.push({
          severity: 'error',
          code: 'INVALID_DATASET_STRUCTURE',
          file: file.filename,
          message: `Dataset file "${file.filename}" must contain a JSON array of transaction records.`,
        });
      } else if (parsed.data.length === 0) {
        fileErrors.push({
          severity: 'error',
          code: 'EMPTY_DATASET_FILE',
          file: file.filename,
          message: `Dataset file "${file.filename}" contains 0 records. Include at least one record.`,
        });
      } else {
        recordCount = parsed.data.length;
        totalRecords += recordCount;

        const txnKey = resolveMappedFieldKey(
          fieldMapping,
          serviceName,
          'transaction_id',
        );
        const eventIdKey = resolveMappedFieldKey(
          fieldMapping,
          serviceName,
          'event_id',
        );
        const timestampKey = resolveMappedFieldKey(
          fieldMapping,
          serviceName,
          'timestamp',
        );

        const seenEventIds = new Set<string>();

        parsed.data.forEach((item, index) => {
          const row = index + 1;
          if (!isPlainObject(item)) {
            fileErrors.push({
              severity: 'error',
              code: 'INVALID_RECORD_OBJECT',
              file: file.filename,
              row,
              message: `Record #${row} in "${file.filename}" must be a JSON object.`,
            });
            return;
          }

          Object.keys(item).forEach((k) => detectedFieldSet.add(k));

          // Check required transaction identifier unless explicit unmapped upload mode
          if (!allowUnmappedFields) {
            const txnVal = item[txnKey];
            if (
              txnVal === undefined ||
              txnVal === null ||
              String(txnVal).trim().length === 0
            ) {
              fileErrors.push({
                severity: 'error',
                code: 'MISSING_REQUIRED_FIELD',
                file: file.filename,
                row,
                field: txnKey,
                message: `Record #${row} in "${file.filename}" is missing required field "${txnKey}".`,
              });
            }
          }

          // Validate timestamp if present
          if (timestampKey in item) {
            const tsVal = item[timestampKey];
            if (
              typeof tsVal !== 'string' ||
              tsVal.trim().length === 0 ||
              Number.isNaN(Date.parse(tsVal))
            ) {
              fileErrors.push({
                severity: 'error',
                code: 'INVALID_TIMESTAMP',
                file: file.filename,
                row,
                field: timestampKey,
                message: `Record #${row} in "${file.filename}" has an invalid "${timestampKey}" value.`,
              });
            }
          }

          // Detect empty or duplicate event_id within a file
          if (eventIdKey in item) {
            const evtVal = item[eventIdKey];
            if (
              evtVal === null ||
              evtVal === undefined ||
              String(evtVal).trim().length === 0
            ) {
              fileErrors.push({
                severity: 'error',
                code: 'MISSING_REQUIRED_FIELD',
                file: file.filename,
                row,
                field: eventIdKey,
                message: `Record #${row} in "${file.filename}" has an empty "${eventIdKey}".`,
              });
            } else {
              const evtStr = String(evtVal).trim();
              if (seenEventIds.has(evtStr)) {
                fileWarnings.push({
                  severity: 'warning',
                  code: 'DUPLICATE_IDENTIFIER',
                  file: file.filename,
                  row,
                  field: eventIdKey,
                  message: `Duplicate "${eventIdKey}" ("${evtStr}") detected at record #${row} in "${file.filename}".`,
                });
              }
              seenEventIds.add(evtStr);
            }
          }
        });
      }
    }

    allErrors.push(...fileErrors);
    allWarnings.push(...fileWarnings);

    fileReports.push({
      filename: file.filename,
      serviceName,
      fileKind: kind,
      sizeBytes: file.content.length,
      recordCount,
      detectedFields: Array.from(detectedFieldSet),
      validationStatus: fileErrors.length === 0 ? 'VALID' : 'INVALID',
      errors: fileErrors,
      warnings: fileWarnings,
      parsedData: parsed.ok ? parsed.data : undefined,
    });
  }

  if (options.uploadType === 'ZIP' && !hasProjectInfo) {
    allErrors.push({
      severity: 'error',
      code: 'MISSING_PROJECT_INFO',
      file: 'project_info.json',
      message:
        'ZIP archive must include a valid "project_info.json" metadata file.',
    });
  }

  if (datasetFileCount === 0) {
    allErrors.push({
      severity: 'error',
      code: 'NO_DATASET_FILES',
      file: 'dataset',
      message:
        'Upload must include at least one transaction dataset JSON file (for example, payments.json).',
    });
  }

  if (totalRecords > maxRecords) {
    allErrors.push({
      severity: 'error',
      code: 'RECORD_LIMIT_EXCEEDED',
      file: 'dataset',
      message: `Dataset contains ${totalRecords} total records, exceeding the MVP limit of ${maxRecords} records.`,
    });
  }

  return {
    valid: allErrors.length === 0,
    totalRecords,
    files: fileReports,
    errors: allErrors,
    warnings: allWarnings,
    projectInfo,
    fieldMapping,
  };
}
