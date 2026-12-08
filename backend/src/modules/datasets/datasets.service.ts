import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DatasetStatus,
  DatasetSummary,
  SourceFileKind,
  SourceFileSummary,
  ValidationIssue,
} from '@flowproof/shared';
import { MVP_DEFAULTS } from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { getEnv } from '../../config/env';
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
  removeDatasetStorage,
  saveDatasetFiles,
} from '../../storage/upload-storage';

export interface ProcessDatasetUploadInput {
  projectId: string;
  userId: string;
  stagedFiles: Array<{ originalname: string; path: string; size: number }>;
  datasetName?: string;
  allowUnmappedFields?: boolean;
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

function mapDataset(row: {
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

      return mapDataset(created);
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

  return rows.map(mapDataset);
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

  return mapDataset(row);
}
