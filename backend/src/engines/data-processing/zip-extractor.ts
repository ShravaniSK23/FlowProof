import path from 'node:path';
import JSZip from 'jszip';
import type { ValidationIssue } from '@flowproof/shared';

export interface ZipExtractionLimits {
  maxZipBytes: number;
  maxJsonBytes: number;
  maxArchiveEntries: number;
  maxDecompressedBytes: number;
}

export interface ExtractedZipEntry {
  filename: string;
  sizeBytes: number;
  content: Buffer;
}

export interface ExtractedArchiveResult {
  files: ExtractedZipEntry[];
  totalDecompressedBytes: number;
}

export class ZipSecurityError extends Error {
  public readonly code: string;
  public readonly details: ValidationIssue[];

  constructor(code: string, message: string, details: ValidationIssue[] = []) {
    super(message);
    this.name = 'ZipSecurityError';
    this.code = code;
    this.details =
      details.length > 0
        ? details
        : [{ severity: 'error', code, file: 'archive.zip', message }];
  }
}

function hasZipMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  const b0 = buffer[0];
  const b1 = buffer[1];
  const b2 = buffer[2];
  const b3 = buffer[3];
  // PK\x03\x04 (local file header), PK\x05\x06 (empty archive), PK\x07\x08 (spanned)
  return (
    b0 === 0x50 &&
    b1 === 0x4b &&
    ((b2 === 0x03 && b3 === 0x04) ||
      (b2 === 0x05 && b3 === 0x06) ||
      (b2 === 0x07 && b3 === 0x08))
  );
}

function isSafeArchiveEntryPath(rawPath: string): {
  safe: boolean;
  normalized: string;
  reason?: string;
} {
  if (!rawPath || rawPath.includes('\0')) {
    return {
      safe: false,
      normalized: '',
      reason: 'Archive entry path contains invalid characters.',
    };
  }

  if (
    rawPath.startsWith('/') ||
    rawPath.startsWith('\\') ||
    /^[a-zA-Z]:/.test(rawPath)
  ) {
    return {
      safe: false,
      normalized: '',
      reason: `Unsafe absolute path "${rawPath}" is not permitted in ZIP archives.`,
    };
  }

  if (rawPath.includes('\\')) {
    const backslashSegments = rawPath.split('\\');
    if (backslashSegments.some((seg) => seg === '..')) {
      return {
        safe: false,
        normalized: '',
        reason: `Unsafe path traversal "${rawPath}" is not permitted in ZIP archives.`,
      };
    }
  }

  const slashNormalized = rawPath.replace(/\\/g, '/');
  const segments = slashNormalized.split('/').filter((seg) => seg.length > 0);
  if (segments.some((seg) => seg === '..' || seg === '.')) {
    return {
      safe: false,
      normalized: '',
      reason: `Unsafe path traversal "${rawPath}" is not permitted in ZIP archives.`,
    };
  }

  const posixNormalized = path.posix.normalize(slashNormalized);
  if (
    posixNormalized.startsWith('..') ||
    path.posix.isAbsolute(posixNormalized)
  ) {
    return {
      safe: false,
      normalized: '',
      reason: `Unsafe path "${rawPath}" is not permitted in ZIP archives.`,
    };
  }

  return { safe: true, normalized: posixNormalized };
}

function readEntryWithLimit(
  entry: JSZip.JSZipObject,
  filename: string,
  maxEntryBytes: number,
  remainingTotalBytes: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let entryBytes = 0;
    let settled = false;

    const stream = entry.nodeStream('nodebuffer');

    const fail = (err: ZipSecurityError) => {
      if (settled) return;
      settled = true;
      if ('destroy' in stream && typeof stream.destroy === 'function') {
        stream.destroy();
      }
      reject(err);
    };

    stream.on('data', (chunk: Buffer) => {
      if (settled) return;
      entryBytes += chunk.length;
      if (entryBytes > maxEntryBytes) {
        fail(
          new ZipSecurityError(
            'ARCHIVE_LIMIT_EXCEEDED',
            `File "${filename}" exceeds the maximum per-file decompressed size limit (${maxEntryBytes} bytes).`,
            [
              {
                severity: 'error',
                code: 'ARCHIVE_LIMIT_EXCEEDED',
                file: filename,
                message: `Decompressed size exceeds ${maxEntryBytes} bytes.`,
              },
            ],
          ),
        );
        return;
      }

      if (entryBytes > remainingTotalBytes) {
        fail(
          new ZipSecurityError(
            'ARCHIVE_LIMIT_EXCEEDED',
            'Total decompressed archive size exceeds the allowed safety limit.',
            [
              {
                severity: 'error',
                code: 'ARCHIVE_LIMIT_EXCEEDED',
                file: filename,
                message:
                  'Total decompressed archive size exceeds allowed safety limit.',
              },
            ],
          ),
        );
        return;
      }

      chunks.push(chunk);
    });

    stream.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, entryBytes));
    });

    stream.on('error', () => {
      fail(
        new ZipSecurityError(
          'INVALID_ZIP_FORMAT',
          `Failed to decompress archive entry "${filename}".`,
        ),
      );
    });
  });
}

export async function extractZipBuffer(
  buffer: Buffer,
  limits: ZipExtractionLimits,
): Promise<ExtractedArchiveResult> {
  if (buffer.length === 0) {
    throw new ZipSecurityError(
      'EMPTY_ARCHIVE',
      'Uploaded ZIP file is empty.',
    );
  }

  if (buffer.length > limits.maxZipBytes) {
    throw new ZipSecurityError(
      'ARCHIVE_LIMIT_EXCEEDED',
      `ZIP file exceeds maximum allowed upload size of ${limits.maxZipBytes} bytes.`,
    );
  }

  if (!hasZipMagicBytes(buffer)) {
    throw new ZipSecurityError(
      'INVALID_ZIP_FORMAT',
      'Uploaded file is not a valid ZIP archive.',
    );
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  } catch {
    throw new ZipSecurityError(
      'INVALID_ZIP_FORMAT',
      'Uploaded ZIP archive is corrupt or unreadable.',
    );
  }

  const allEntries = Object.values(zip.files);
  const fileEntries: Array<{ entry: JSZip.JSZipObject; normalized: string }> = [];

  for (const entry of allEntries) {
    const pathCheck = isSafeArchiveEntryPath(entry.name);
    if (!pathCheck.safe) {
      throw new ZipSecurityError(
        'UNSAFE_ARCHIVE_PATH',
        pathCheck.reason ?? 'Unsafe archive path detected.',
        [
          {
            severity: 'error',
            code: 'UNSAFE_ARCHIVE_PATH',
            file: entry.name,
            message: pathCheck.reason ?? 'Unsafe archive path detected.',
          },
        ],
      );
    }

    // Reject symlinks if POSIX mode bits indicate S_IFLNK (0o120000)
    const unixPerms = (entry as unknown as { unixPermissions?: number | null })
      .unixPermissions;
    if (typeof unixPerms === 'number' && (unixPerms & 0o170000) === 0o120000) {
      throw new ZipSecurityError(
        'UNSAFE_ARCHIVE_PATH',
        `Symbolic links are not permitted in uploaded archives ("${entry.name}").`,
      );
    }

    if (entry.dir) {
      continue;
    }

    // Ignore macOS resource-fork metadata folders if created by Finder
    if (
      pathCheck.normalized.startsWith('__MACOSX/') ||
      path.posix.basename(pathCheck.normalized) === '.DS_Store'
    ) {
      continue;
    }

    if (!pathCheck.normalized.toLowerCase().endsWith('.json')) {
      throw new ZipSecurityError(
        'UNSUPPORTED_FILE_TYPE',
        `Unsupported file type "${pathCheck.normalized}". Only .json files are permitted inside ZIP archives.`,
        [
          {
            severity: 'error',
            code: 'UNSUPPORTED_FILE_TYPE',
            file: pathCheck.normalized,
            message: 'Only .json files are permitted inside ZIP archives.',
          },
        ],
      );
    }

    fileEntries.push({ entry, normalized: pathCheck.normalized });
  }

  if (fileEntries.length === 0) {
    throw new ZipSecurityError(
      'EMPTY_ARCHIVE',
      'ZIP archive contains no JSON files.',
    );
  }

  if (fileEntries.length > limits.maxArchiveEntries) {
    throw new ZipSecurityError(
      'ARCHIVE_LIMIT_EXCEEDED',
      `ZIP archive contains ${fileEntries.length} files, exceeding the limit of ${limits.maxArchiveEntries} entries.`,
    );
  }

  const seenNames = new Set<string>();
  const extractedFiles: ExtractedZipEntry[] = [];
  let totalDecompressedBytes = 0;

  for (const { entry, normalized } of fileEntries) {
    const basenameKey = path.posix.basename(normalized).toLowerCase();
    if (seenNames.has(basenameKey)) {
      throw new ZipSecurityError(
        'DUPLICATE_ARCHIVE_FILE',
        `Duplicate JSON filename "${path.posix.basename(normalized)}" found in archive.`,
      );
    }
    seenNames.add(basenameKey);

    const remainingTotal = limits.maxDecompressedBytes - totalDecompressedBytes;
    const content = await readEntryWithLimit(
      entry,
      normalized,
      limits.maxJsonBytes,
      remainingTotal,
    );

    totalDecompressedBytes += content.length;
    extractedFiles.push({
      filename: normalized,
      sizeBytes: content.length,
      content,
    });
  }

  return {
    files: extractedFiles,
    totalDecompressedBytes,
  };
}
