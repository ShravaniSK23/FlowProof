import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DatasetFieldMapping,
  DatasetMappingPreview,
  DatasetNormalisationResult,
  DatasetStatus,
  DatasetSummary,
  NormalisedTransactionRecord,
  SourceFileKind,
  SourceFileSummary,
  ValidationIssue,
} from '@flowproof/shared';
import { MVP_DEFAULTS } from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { getEnv } from '../../config/env';
import { correlateTransactions } from '../../engines/correlation/correlation-engine';
import {
  buildDefaultMappingForFiles,
  mapRecordFields,
  parseFieldMappingFileJson,
  suggestFieldMappings,
} from '../../engines/data-processing/field-mapper';
import { parseJsonBuffer } from '../../engines/data-processing/json-parser';
import { normalizeRecords } from '../../engines/data-processing/normalizer';
import {
  extractZipBuffer,
  ZipSecurityError,
} from '../../engines/data-processing/zip-extractor';
import { validateUploadedFiles } from '../../engines/data-processing/validator';
import {
  NotFoundError,
  ValidationError,
} from '../../middleware/error-handler';
import {
  cleanupStagingFiles,
  readDatasetSourceFileBuffer,
  removeDatasetStorage,
  saveDatasetFiles,
} from '../../storage/upload-storage';

export interface ProcessDatasetUploadInput {
  projectId: string;
  userId: string;
  stagedFiles: Array<{ originalname: string; path: string; size: number }>;
  datasetName?: string;
  allowUnmappedFields?: boolean;
  parentFieldMappingConfig?: DatasetFieldMapping;
}

function sanitizeDisplayFilename(rawName: string): string {
  const base = path.basename(rawName.replace(/\\/g, '/')).trim();
  return base.length > 0 ? base : 'upload.json';
}

function mapSourceFile(row: {
  id: string;
  filename: string;
  serviceName: string | null;
  fileKind: string;
  sizeBytes: number;
  recordCount: number;
  detectedFields: string[];
  validationStatus: string;
  validationErrors: unknown;
}): SourceFileSummary {
  const warnings = Array.isArray(row.validationErrors)
    ? (row.validationErrors as ValidationIssue[])
    : [];
  return {
    id: row.id,
    filename: row.filename,
    serviceName: row.serviceName,
    fileKind: row.fileKind as SourceFileKind,
    sizeBytes: row.sizeBytes,
    recordCount: row.recordCount,
    detectedFields: row.detectedFields,
    validationStatus: row.validationStatus as 'VALID' | 'INVALID',
    warnings,
  };
}

export function mapDatasetSummary(row: {
  id: string;
  projectId: string;
  name: string;
  uploadType: string;
  status: string;
  originalFilename: string;
  totalSizeBytes: number;
  fileCount: number;
  recordCount: number;
  validationSummary: unknown;
  createdAt: Date;
  updatedAt: Date;
  sourceFiles?: Array<{
    id: string;
    filename: string;
    serviceName: string | null;
    fileKind: string;
    sizeBytes: number;
    recordCount: number;
    detectedFields: string[];
    validationStatus: string;
    validationErrors: unknown;
  }>;
}): DatasetSummary {
  const summaryObj =
    row.validationSummary &&
    typeof row.validationSummary === 'object' &&
    !Array.isArray(row.validationSummary)
      ? (row.validationSummary as { warnings?: ValidationIssue[] })
      : {};

  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    uploadType: row.uploadType as 'ZIP' | 'JSON',
    status: row.status as DatasetStatus,
    originalFilename: row.originalFilename,
    totalSizeBytes: row.totalSizeBytes,
    fileCount: row.fileCount,
    recordCount: row.recordCount,
    warnings: Array.isArray(summaryObj.warnings) ? summaryObj.warnings : [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(row.sourceFiles
      ? { sourceFiles: row.sourceFiles.map(mapSourceFile) }
      : {}),
  };
}

export async function processAndCreateDataset(
  input: ProcessDatasetUploadInput,
): Promise<DatasetSummary> {
  const stagingPaths = input.stagedFiles.map((f) => f.path);

  try {
    if (input.stagedFiles.length === 0) {
      throw new ValidationError(
        'No files were uploaded. Please provide a .zip archive or .json dataset files.',
      );
    }

    const env = getEnv();
    const zipFiles = input.stagedFiles.filter(
      (f) => path.extname(f.originalname).toLowerCase() === '.zip',
    );
    const jsonFiles = input.stagedFiles.filter(
      (f) => path.extname(f.originalname).toLowerCase() === '.json',
    );

    if (zipFiles.length > 0 && jsonFiles.length > 0) {
      throw new ValidationError(
        'Upload either a single .zip archive or individual .json files, not both together.',
      );
    }

    if (zipFiles.length > 1) {
      throw new ValidationError(
        'Only one .zip archive can be uploaded per dataset.',
      );
    }

    const uploadType: 'ZIP' | 'JSON' = zipFiles.length === 1 ? 'ZIP' : 'JSON';
    let originalArchive: { filename: string; content: Buffer } | null = null;
    let jsonEntries: Array<{ filename: string; content: Buffer }> = [];
    let totalSizeBytes = 0;

    if (uploadType === 'ZIP') {
      const zipMeta = zipFiles[0]!;
      const zipBuffer = await fs.promises.readFile(zipMeta.path);
      totalSizeBytes = zipBuffer.length;

      try {
        const extracted = await extractZipBuffer(zipBuffer, {
          maxZipBytes: env.UPLOAD_MAX_ZIP_BYTES,
          maxJsonBytes: env.UPLOAD_MAX_JSON_BYTES,
          maxArchiveEntries: env.UPLOAD_MAX_ARCHIVE_ENTRIES,
          maxDecompressedBytes: env.UPLOAD_MAX_DECOMPRESSED_BYTES,
        });
        originalArchive = {
          filename: sanitizeDisplayFilename(zipMeta.originalname),
          content: zipBuffer,
        };
        jsonEntries = extracted.files.map((f) => ({
          filename: f.filename,
          content: f.content,
        }));
      } catch (err) {
        if (err instanceof ZipSecurityError) {
          throw new ValidationError(
            err.message,
            err.details.map((d) => ({
              file: d.file,
              field: d.field,
              message: d.message,
            })),
          );
        }
        throw err;
      }
    } else {
      const seenJsonNames = new Set<string>();
      for (const jf of jsonFiles) {
        const safeName = sanitizeDisplayFilename(jf.originalname);
        const lowerKey = safeName.toLowerCase();
        if (seenJsonNames.has(lowerKey)) {
          throw new ValidationError(
            `Duplicate filename "${safeName}" in upload.`,
            [{ file: safeName, message: 'Duplicate filename.' }],
          );
        }
        seenJsonNames.add(lowerKey);

        const buf = await fs.promises.readFile(jf.path);
        if (buf.length > env.UPLOAD_MAX_JSON_BYTES) {
          throw new ValidationError(
            `JSON file "${safeName}" exceeds the maximum size limit (${env.UPLOAD_MAX_JSON_BYTES} bytes).`,
            [
              {
                file: safeName,
                message: `Exceeds ${env.UPLOAD_MAX_JSON_BYTES} bytes.`,
              },
            ],
          );
        }
        totalSizeBytes += buf.length;
        jsonEntries.push({ filename: safeName, content: buf });
      }
    }

    const validation = validateUploadedFiles({
      uploadType,
      files: jsonEntries,
      maxRecordsPerDataset: MVP_DEFAULTS.MAX_RECORDS_PER_DATASET,
      allowUnmappedFields: input.allowUnmappedFields,
    });

    if (!validation.valid) {
      throw new ValidationError(
        'Dataset validation failed. Please review the file errors below.',
        validation.errors.map((e) => ({
          file: e.file,
          field: e.field,
          message: e.message,
        })),
      );
    }

    const datasetId = randomUUID();
    const stored = await saveDatasetFiles(
      input.projectId,
      datasetId,
      originalArchive,
      jsonEntries,
    );

    const primaryOriginalName =
      uploadType === 'ZIP'
        ? sanitizeDisplayFilename(zipFiles[0]!.originalname)
        : jsonEntries.map((j) => j.filename).join(', ');

    const derivedName =
      input.datasetName?.trim() ||
      (typeof validation.projectInfo?.name === 'string' &&
      validation.projectInfo.name.trim().length > 0
        ? validation.projectInfo.name.trim()
        : uploadType === 'ZIP'
          ? primaryOriginalName.replace(/\.zip$/i, '')
          : `JSON Upload (${jsonEntries.length} file${jsonEntries.length === 1 ? '' : 's'})`);

    try {
      const hasEmbeddedMappingFile = validation.files.some(
        (f) => f.fileKind === 'FIELD_MAPPING',
      );
      const created = await prisma.$transaction(async (tx) => {
        const dataset = await tx.dataset.create({
          data: {
            id: datasetId,
            projectId: input.projectId,
            uploadedById: input.userId,
            name: derivedName.slice(0, 120),
            uploadType,
            status: 'VALIDATED',
            originalFilename: primaryOriginalName.slice(0, 255),
            storagePath: stored.archiveRelativePath ?? stored.datasetRelativeDir,
            totalSizeBytes,
            fileCount: validation.files.length,
            recordCount: validation.totalRecords,
            validationSummary: {
              warnings: validation.warnings,
            } as unknown as Prisma.InputJsonValue,
            ...(!hasEmbeddedMappingFile && input.parentFieldMappingConfig
              ? {
                  fieldMappingConfig:
                    input.parentFieldMappingConfig as unknown as Prisma.InputJsonValue,
                }
              : {}),
            sourceFiles: {
              create: validation.files.map((fileReport) => ({
                projectId: input.projectId,
                filename: fileReport.filename,
                serviceName: fileReport.serviceName,
                fileKind: fileReport.fileKind,
                sizeBytes: fileReport.sizeBytes,
                recordCount: fileReport.recordCount,
                detectedFields: fileReport.detectedFields,
                storagePath:
                  stored.fileRelativePaths.get(fileReport.filename) ?? null,
                validationStatus: fileReport.validationStatus,
                validationErrors:
                  fileReport.warnings as unknown as Prisma.InputJsonValue,
              })),
            },
          },
          include: {
            sourceFiles: {
              orderBy: { filename: 'asc' },
            },
          },
        });

        await tx.auditEvent.create({
          data: {
            projectId: input.projectId,
            actorId: input.userId,
            action: 'DATASET_UPLOADED',
            targetType: 'DATASET',
            targetId: dataset.id,
            metadata: {
              name: dataset.name,
              uploadType,
              fileCount: dataset.fileCount,
              recordCount: dataset.recordCount,
            },
          },
        });

        return dataset;
      });

      return mapDatasetSummary(created);
    } catch (dbErr) {
      await removeDatasetStorage(input.projectId, datasetId);
      throw dbErr;
    }
  } finally {
    await cleanupStagingFiles(stagingPaths);
  }
}

export async function listDatasets(projectId: string): Promise<DatasetSummary[]> {
  const rows = await prisma.dataset.findMany({
    where: { projectId },
    include: {
      sourceFiles: {
        orderBy: { filename: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map(mapDatasetSummary);
}

export async function getDatasetById(
  projectId: string,
  datasetId: string,
): Promise<DatasetSummary> {
  const row = await prisma.dataset.findFirst({
    where: { id: datasetId, projectId },
    include: {
      sourceFiles: {
        orderBy: { filename: 'asc' },
      },
    },
  });

  if (!row) {
    throw new NotFoundError('Dataset not found.');
  }

  return mapDatasetSummary(row);
}

const BATCH_INSERT_SIZE = 1000;

async function resolveInitialMapping(
  dataset: {
    fieldMappingConfig: unknown;
    sourceFiles: Array<{
      id: string;
      filename: string;
      serviceName: string | null;
      fileKind: string;
      recordCount: number;
      detectedFields: string[];
      storagePath: string | null;
    }>;
  },
  overrideMapping?: DatasetFieldMapping,
): Promise<DatasetFieldMapping> {
  const datasetFiles = dataset.sourceFiles.filter(
    (sf) => sf.fileKind === 'DATASET',
  );

  if (
    overrideMapping &&
    ((overrideMapping.services &&
      Object.keys(overrideMapping.services).length > 0) ||
      (overrideMapping.global && Object.keys(overrideMapping.global).length > 0))
  ) {
    return buildDefaultMappingForFiles(datasetFiles, overrideMapping);
  }

  if (
    dataset.fieldMappingConfig &&
    typeof dataset.fieldMappingConfig === 'object' &&
    !Array.isArray(dataset.fieldMappingConfig)
  ) {
    return buildDefaultMappingForFiles(
      datasetFiles,
      dataset.fieldMappingConfig as DatasetFieldMapping,
    );
  }

  const mappingFile = dataset.sourceFiles.find(
    (sf) => sf.fileKind === 'FIELD_MAPPING' && sf.storagePath,
  );
  if (mappingFile?.storagePath) {
    const buf = await readDatasetSourceFileBuffer(mappingFile.storagePath);
    const parsed = parseJsonBuffer(mappingFile.filename, buf);
    if (
      parsed.ok &&
      typeof parsed.data === 'object' &&
      parsed.data !== null &&
      !Array.isArray(parsed.data)
    ) {
      const parsedMap = parseFieldMappingFileJson(
        parsed.data as Record<string, unknown>,
      );
      return buildDefaultMappingForFiles(datasetFiles, parsedMap);
    }
  }

  return buildDefaultMappingForFiles(datasetFiles);
}

export async function getFieldMappingPreview(
  projectId: string,
  datasetId: string,
  overrideMapping?: DatasetFieldMapping,
  defaultCurrency?: string,
): Promise<DatasetMappingPreview> {
  const dataset = await prisma.dataset.findFirst({
    where: { id: datasetId, projectId },
    include: {
      project: { select: { currency: true, zipRetentionDays: true } },
      sourceFiles: { orderBy: { filename: 'asc' } },
    },
  });

  if (!dataset) {
    throw new NotFoundError('Dataset not found.');
  }

  const datasetFiles = dataset.sourceFiles.filter(
    (sf) => sf.fileKind === 'DATASET',
  );
  const effectiveMapping = await resolveInitialMapping(dataset, overrideMapping);
  const currencyFallback = defaultCurrency ?? dataset.project.currency;

  // Gather up to 3 sample records across dataset files for preview
  const sampleInputs: Array<{
    rawRecord: Record<string, unknown>;
    mapped: ReturnType<typeof mapRecordFields>;
    sourceFilename: string;
    sourceFileId: string;
    recordIndex: number;
  }> = [];

  for (const sf of datasetFiles) {
    if (sampleInputs.length >= 3) break;
    if (!sf.storagePath) continue;

    const buf = await readDatasetSourceFileBuffer(sf.storagePath);
    const parsed = parseJsonBuffer(sf.filename, buf);
    if (!parsed.ok || !Array.isArray(parsed.data)) continue;

    const needed = 3 - sampleInputs.length;
    for (let i = 0; i < Math.min(parsed.data.length, needed); i += 1) {
      const raw = parsed.data[i];
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        continue;
      }
      const rawObj = raw as Record<string, unknown>;
      sampleInputs.push({
        rawRecord: rawObj,
        mapped: mapRecordFields(rawObj, {
          sourceFilename: sf.filename,
          defaultServiceName: sf.serviceName,
          mapping: effectiveMapping,
        }),
        sourceFilename: sf.filename,
        sourceFileId: sf.id,
        recordIndex: i,
      });
    }
  }

  const normalisedPreview = normalizeRecords(sampleInputs, {
    defaultCurrency: currencyFallback,
  });

  return {
    datasetId: dataset.id,
    files: datasetFiles.map((sf) => ({
      sourceFileId: sf.id,
      filename: sf.filename,
      serviceName:
        effectiveMapping.services?.[sf.filename]?.serviceName ??
        sf.serviceName ??
        sf.filename.replace(/\.json$/i, ''),
      recordCount: sf.recordCount,
      detectedFields: sf.detectedFields,
      suggestions: suggestFieldMappings(sf.detectedFields),
    })),
    mapping: effectiveMapping,
    previewRecords: normalisedPreview.records,
    errors: normalisedPreview.errors,
  };
}

export async function normaliseAndPersistDataset(
  projectId: string,
  datasetId: string,
  userId: string,
  overrideMapping?: DatasetFieldMapping,
  defaultCurrency?: string,
): Promise<DatasetNormalisationResult> {
  const dataset = await prisma.dataset.findFirst({
    where: { id: datasetId, projectId },
    include: {
      project: { select: { currency: true, zipRetentionDays: true } },
      sourceFiles: { orderBy: { filename: 'asc' } },
    },
  });

  if (!dataset) {
    throw new NotFoundError('Dataset not found.');
  }

  const datasetFiles = dataset.sourceFiles.filter(
    (sf) => sf.fileKind === 'DATASET',
  );
  if (datasetFiles.length === 0) {
    throw new ValidationError('Dataset has no transaction source files.');
  }

  const effectiveMapping = await resolveInitialMapping(dataset, overrideMapping);
  const currencyFallback = defaultCurrency ?? dataset.project.currency;

  const allNormalised: NormalisedTransactionRecord[] = [];
  const allErrors: ValidationIssue[] = [];

  for (const sf of datasetFiles) {
    if (!sf.storagePath) continue;
    const buf = await readDatasetSourceFileBuffer(sf.storagePath);
    const parsed = parseJsonBuffer(sf.filename, buf);
    if (!parsed.ok || !Array.isArray(parsed.data)) {
      allErrors.push({
        severity: 'error',
        code: 'INVALID_DATASET_STRUCTURE',
        file: sf.filename,
        message: `Stored source file "${sf.filename}" could not be parsed as an array.`,
      });
      continue;
    }

    const fileInputs = parsed.data
      .map((raw, idx) => {
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
          return null;
        }
        const rawObj = raw as Record<string, unknown>;
        return {
          rawRecord: rawObj,
          mapped: mapRecordFields(rawObj, {
            sourceFilename: sf.filename,
            defaultServiceName: sf.serviceName,
            mapping: effectiveMapping,
          }),
          sourceFilename: sf.filename,
          sourceFileId: sf.id,
          recordIndex: idx,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const normalised = normalizeRecords(fileInputs, {
      defaultCurrency: currencyFallback,
    });
    allErrors.push(...normalised.errors);
    allNormalised.push(...normalised.records);
  }

  if (allErrors.length > 0) {
    throw new ValidationError(
      'Normalisation failed due to mapping or data errors.',
      allErrors.map((e) => ({
        file: e.file,
        field: e.field,
        message: e.message,
      })),
    );
  }

  const correlation = correlateTransactions(allNormalised);
  if (correlation.uncorrelatableRecords.length > 0) {
    throw new ValidationError(
      correlation.diagnosticMessage ??
        'Some records could not be correlated.',
      correlation.uncorrelatableRecords.map((u) => ({
        field: 'transaction_id',
        message: `${u.serviceName} record #${u.recordIndex + 1}: ${u.reason}`,
      })),
    );
  }

  const updatedDataset = await prisma.$transaction(async (tx) => {
    await tx.transactionRecord.deleteMany({
      where: { datasetId: dataset.id, projectId },
    });

    for (let i = 0; i < allNormalised.length; i += BATCH_INSERT_SIZE) {
      const batch = allNormalised.slice(i, i + BATCH_INSERT_SIZE);
      await tx.transactionRecord.createMany({
        data: batch.map((rec) => ({
          projectId,
          datasetId: dataset.id,
          sourceFileId: rec.sourceFileId!,
          recordIndex: rec.recordIndex,
          transactionId: rec.transaction_id,
          eventId: rec.event_id ?? null,
          serviceName: rec.service_name,
          eventType: rec.event_type,
          status: rec.status,
          amount: rec.amount !== undefined ? rec.amount : null,
          currency: rec.currency ?? null,
          timestamp: new Date(rec.timestamp),
          rawPayload: rec.rawPayload as unknown as Prisma.InputJsonValue,
        })),
      });
    }

    const updated = await tx.dataset.update({
      where: { id: dataset.id },
      data: {
        status: 'NORMALISED',
        recordCount: allNormalised.length,
        fieldMappingConfig: effectiveMapping as unknown as Prisma.InputJsonValue,
      },
      include: {
        sourceFiles: { orderBy: { filename: 'asc' } },
      },
    });

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId: userId,
        action: 'DATASET_NORMALISED',
        targetType: 'DATASET',
        targetId: dataset.id,
        metadata: {
          normalisedCount: allNormalised.length,
          totalTransactions: correlation.totalTransactions,
          crossServiceTransactions: correlation.crossServiceTransactions,
          servicesDetected: correlation.servicesDetected,
        },
      },
    });

    return updated;
  });

  const shouldPurgeRawImmediately = dataset.project.zipRetentionDays === 0;
  if (shouldPurgeRawImmediately) {
    await removeDatasetStorage(projectId, dataset.id);
    await prisma.$transaction([
      prisma.dataset.update({
        where: { id: dataset.id },
        data: { storagePath: null },
      }),
      prisma.sourceFile.updateMany({
        where: { datasetId: dataset.id, projectId },
        data: { storagePath: null },
      }),
    ]);
  }

  return {
    dataset: mapDatasetSummary(updatedDataset),
    normalisedCount: allNormalised.length,
    correlation: {
      totalTransactions: correlation.totalTransactions,
      crossServiceTransactions: correlation.crossServiceTransactions,
      singleServiceTransactions: correlation.singleServiceTransactions,
      uncorrelatableRecords: correlation.uncorrelatableRecords.length,
      canCorrelate: correlation.canCorrelate,
      servicesDetected: correlation.servicesDetected,
    },
  };
}

export async function deleteDatasetUploadFiles(
  projectId: string,
  datasetId: string,
  actorId: string,
): Promise<DatasetSummary> {
  const existing = await prisma.dataset.findFirst({
    where: { id: datasetId, projectId },
    include: { sourceFiles: { orderBy: { filename: 'asc' } } },
  });
  if (!existing) {
    throw new NotFoundError('Dataset not found.');
  }

  await removeDatasetStorage(projectId, datasetId);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.sourceFile.updateMany({
      where: { datasetId, projectId },
      data: { storagePath: null },
    });

    const ds = await tx.dataset.update({
      where: { id: datasetId },
      data: { storagePath: null },
      include: { sourceFiles: { orderBy: { filename: 'asc' } } },
    });

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'DATASET_UPLOADS_DELETED',
        targetType: 'DATASET',
        targetId: datasetId,
        metadata: {
          datasetName: existing.name,
          originalFilename: existing.originalFilename,
        },
      },
    });

    return ds;
  });

  return mapDatasetSummary(updated);
}

export async function deleteDatasetCompletely(
  projectId: string,
  datasetId: string,
  actorId: string,
): Promise<void> {
  const existing = await prisma.dataset.findFirst({
    where: { id: datasetId, projectId },
    select: { id: true, name: true },
  });
  if (!existing) {
    throw new NotFoundError('Dataset not found.');
  }

  await removeDatasetStorage(projectId, datasetId);

  await prisma.$transaction(async (tx) => {
    await tx.dataset.delete({ where: { id: datasetId } });
    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'DATASET_DELETED',
        targetType: 'DATASET',
        targetId: datasetId,
        metadata: { datasetName: existing.name },
      },
    });
  });
}
