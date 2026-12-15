import fs from 'node:fs';
import path from 'node:path';

export function getReportsRoot(): string {
  return path.resolve(__dirname, '../../reports');
}

function assertSafeSegment(value: string, label: string): void {
  if (!/^[a-zA-Z0-9._-]+$/.test(value)) {
    throw new Error(`Unsafe ${label} for report storage.`);
  }
}

function resolveContainedPath(baseDir: string, relativePath: string): string {
  const normalizedBase = path.resolve(baseDir);
  const safeRelative = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(normalizedBase, safeRelative);
  if (
    resolved !== normalizedBase &&
    !resolved.startsWith(normalizedBase + path.sep)
  ) {
    throw new Error('Resolved report path escapes reports directory.');
  }
  return resolved;
}

export function ensureReportStorageDirs(): void {
  fs.mkdirSync(getReportsRoot(), { recursive: true });
}

export async function saveReportArtifact(
  projectId: string,
  filename: string,
  content: Buffer,
): Promise<string> {
  assertSafeSegment(projectId, 'projectId');
  assertSafeSegment(filename, 'filename');

  const root = getReportsRoot();
  const relPath = path.posix.join(projectId, filename);
  const fullPath = resolveContainedPath(root, relPath);
  await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.promises.writeFile(fullPath, content);
  return relPath;
}

export async function readReportArtifact(relativePath: string): Promise<Buffer> {
  const fullPath = resolveContainedPath(getReportsRoot(), relativePath);
  return fs.promises.readFile(fullPath);
}

export async function removeProjectReportStorage(
  projectId: string,
): Promise<void> {
  assertSafeSegment(projectId, 'projectId');
  const projectDir = resolveContainedPath(getReportsRoot(), projectId);
  await fs.promises.rm(projectDir, { recursive: true, force: true });
}
