import fs from 'node:fs';
import path from 'node:path';

export function getUploadsRoot(): string {
  return path.resolve(__dirname, '../../uploads');
}

export function getStagingDir(): string {
  return path.join(getUploadsRoot(), '.tmp');
}

export function ensureUploadStorageDirs(): void {
  fs.mkdirSync(getUploadsRoot(), { recursive: true });
  fs.mkdirSync(getStagingDir(), { recursive: true });
}

export async function cleanupStagingFiles(filePaths: string[]): Promise<void> {
  await Promise.all(
    filePaths.map(async (filePath) => {
      try {
        await fs.promises.rm(filePath, { force: true });
      } catch {
        // Ignore cleanup errors for already-removed temp files
      }
    }),
  );
}

function assertSafeId(value: string, label: string): void {
  if (!/^[a-zA-Z0-9-]+$/.test(value)) {
    throw new Error(`Unsafe ${label} identifier for storage.`);
  }
}

function resolveContainedPath(baseDir: string, relativePath: string): string {
  const normalizedBase = path.resolve(baseDir);
  const safeRelative = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(normalizedBase, safeRelative);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error(`Resolved storage path escapes dataset directory.`);
  }
  return resolved;
}

export interface StoredDatasetPaths {
  datasetRelativeDir: string;
  archiveRelativePath: string | null;
  fileRelativePaths: Map<string, string>;
}

export async function saveDatasetFiles(
  projectId: string,
  datasetId: string,
  originalArchive: { filename: string; content: Buffer } | null,
  extractedFiles: Array<{ filename: string; content: Buffer }>,
): Promise<StoredDatasetPaths> {
  assertSafeId(projectId, 'projectId');
  assertSafeId(datasetId, 'datasetId');

  const uploadsRoot = getUploadsRoot();
  const datasetRelativeDir = path.posix.join(projectId, datasetId);
  const datasetDir = resolveContainedPath(uploadsRoot, datasetRelativeDir);
  const filesDir = path.join(datasetDir, 'files');

  await fs.promises.mkdir(filesDir, { recursive: true });

  let archiveRelativePath: string | null = null;
  if (originalArchive) {
    const safeArchiveName = 'archive.zip';
    const archiveDest = resolveContainedPath(datasetDir, safeArchiveName);
    await fs.promises.writeFile(archiveDest, originalArchive.content);
    archiveRelativePath = path.posix.join(datasetRelativeDir, safeArchiveName);
  }

  const fileRelativePaths = new Map<string, string>();
  for (const file of extractedFiles) {
    const dest = resolveContainedPath(filesDir, file.filename);
    await fs.promises.mkdir(path.dirname(dest), { recursive: true });
    await fs.promises.writeFile(dest, file.content);
    fileRelativePaths.set(
      file.filename,
      path.posix.join(datasetRelativeDir, 'files', file.filename.replace(/\\/g, '/')),
    );
  }

  return {
    datasetRelativeDir,
    archiveRelativePath,
    fileRelativePaths,
  };
}

export async function readDatasetSourceFileBuffer(
  relativeStoragePath: string,
): Promise<Buffer> {
  const fullPath = resolveContainedPath(getUploadsRoot(), relativeStoragePath);
  return fs.promises.readFile(fullPath);
}

export async function removeDatasetStorage(
  projectId: string,
  datasetId: string,
): Promise<void> {
  assertSafeId(projectId, 'projectId');
  assertSafeId(datasetId, 'datasetId');
  const datasetDir = resolveContainedPath(
    getUploadsRoot(),
    path.posix.join(projectId, datasetId),
  );
  await fs.promises.rm(datasetDir, { recursive: true, force: true });
}

export async function removeProjectUploadStorage(
  projectId: string,
): Promise<void> {
  assertSafeId(projectId, 'projectId');
  const projectDir = resolveContainedPath(getUploadsRoot(), projectId);
  await fs.promises.rm(projectDir, { recursive: true, force: true });
}
