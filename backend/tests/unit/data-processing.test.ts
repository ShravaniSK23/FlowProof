import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { parseJsonBuffer } from '../../src/engines/data-processing/json-parser';
import { validateUploadedFiles } from '../../src/engines/data-processing/validator';
import {
  extractZipBuffer,
  ZipSecurityError,
} from '../../src/engines/data-processing/zip-extractor';

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures/valid-checkout');

const DEFAULT_LIMITS = {
  maxZipBytes: 1024 * 1024,
  maxJsonBytes: 256 * 1024,
  maxArchiveEntries: 10,
  maxDecompressedBytes: 512 * 1024,
};

async function buildValidFixtureZip(): Promise<Buffer> {
  const zip = new JSZip();
  for (const filename of fs.readdirSync(FIXTURES_DIR)) {
    zip.file(filename, fs.readFileSync(path.join(FIXTURES_DIR, filename)));
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('Data Processing Engine — Part 1 (ZIP, JSON, Validation)', () => {
  it('extracts and validates a valid multi-service ZIP archive', async () => {
    const zipBuffer = await buildValidFixtureZip();
    const extracted = await extractZipBuffer(zipBuffer, DEFAULT_LIMITS);
    expect(extracted.files.length).toBe(4);

    const validation = validateUploadedFiles({
      uploadType: 'ZIP',
      files: extracted.files.map((f) => ({
        filename: f.filename,
        content: f.content,
      })),
    });

    expect(validation.valid).toBe(true);
    expect(validation.totalRecords).toBe(3);
    expect(validation.errors).toEqual([]);
  });

  it('validates a single individual JSON dataset upload without project_info.json', () => {
    const paymentsBuf = fs.readFileSync(
      path.join(FIXTURES_DIR, 'payments.json'),
    );
    const validation = validateUploadedFiles({
      uploadType: 'JSON',
      files: [{ filename: 'payments.json', content: paymentsBuf }],
    });

    expect(validation.valid).toBe(true);
    expect(validation.totalRecords).toBe(1);
    expect(validation.files[0]?.detectedFields).toContain('transaction_id');
  });

  it('rejects malformed JSON syntax with clear file and line error message', () => {
    const malformed = Buffer.from('{\n  "bad": [1, 2,\n}', 'utf8');
    const parsed = parseJsonBuffer('payments.json', malformed);

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe('INVALID_JSON_SYNTAX');
      expect(parsed.error.file).toBe('payments.json');
      expect(parsed.error.message).toContain('payments.json');
    }
  });

  it('detects missing required fields and missing/duplicate identifiers', () => {
    const missingTxn = Buffer.from(
      JSON.stringify([
        {
          event_id: 'EVT-1',
          service_name: 'payments',
          status: 'SUCCESS',
          timestamp: '2026-12-08T10:00:00Z',
        },
        {
          transaction_id: 'TXN-2',
          event_id: '',
          service_name: 'payments',
          status: 'SUCCESS',
          timestamp: '2026-12-08T10:01:00Z',
        },
      ]),
    );

    const result = validateUploadedFiles({
      uploadType: 'JSON',
      files: [{ filename: 'payments.json', content: missingTxn }],
    });

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.field === 'transaction_id')).toBe(true);
    expect(result.errors.some((e) => e.field === 'event_id')).toBe(true);

    // Duplicate event_id in valid records triggers a warning
    const dupEvent = Buffer.from(
      JSON.stringify([
        {
          transaction_id: 'TXN-1',
          event_id: 'WH-100',
          timestamp: '2026-12-08T10:00:00Z',
        },
        {
          transaction_id: 'TXN-1',
          event_id: 'WH-100',
          timestamp: '2026-12-08T10:00:01Z',
        },
      ]),
    );
    const dupResult = validateUploadedFiles({
      uploadType: 'JSON',
      files: [{ filename: 'webhooks.json', content: dupEvent }],
    });
    expect(dupResult.valid).toBe(true);
    expect(dupResult.warnings.some((w) => w.code === 'DUPLICATE_IDENTIFIER')).toBe(
      true,
    );
  });

  it('validates custom fields when field_mapping.json is provided', () => {
    const customMapping = Buffer.from(
      JSON.stringify({
        billing: {
          transaction_id: 'txn_ref',
          timestamp: 'created_at',
        },
      }),
    );
    const customRecords = Buffer.from(
      JSON.stringify([
        { txn_ref: 'TXN-55', created_at: '2026-12-08T10:00:00Z', amt: 1200 },
      ]),
    );

    const res = validateUploadedFiles({
      uploadType: 'JSON',
      files: [
        { filename: 'field_mapping.json', content: customMapping },
        { filename: 'billing.json', content: customRecords },
      ],
    });

    expect(res.valid).toBe(true);
    expect(res.totalRecords).toBe(1);
  });

  it('rejects ZIP path traversal (../ and absolute paths)', async () => {
    const traversalZip = new JSZip();
    traversalZip.file('../evil.json', '[]');
    const buf1 = await traversalZip.generateAsync({ type: 'nodebuffer' });

    await expect(extractZipBuffer(buf1, DEFAULT_LIMITS)).rejects.toThrowError(
      ZipSecurityError,
    );

    const absZip = new JSZip();
    absZip.file('/etc/evil.json', '[]');
    const buf2 = await absZip.generateAsync({ type: 'nodebuffer' });

    await expect(extractZipBuffer(buf2, DEFAULT_LIMITS)).rejects.toMatchObject({
      code: 'UNSAFE_ARCHIVE_PATH',
    });
  });

  it('rejects non-ZIP files, unsupported extensions, excessive entries, and ZIP bombs', async () => {
    // Fake ZIP magic bytes
    await expect(
      extractZipBuffer(Buffer.from('not a zip file'), DEFAULT_LIMITS),
    ).rejects.toMatchObject({ code: 'INVALID_ZIP_FORMAT' });

    // Unsupported file extension
    const exeZip = new JSZip();
    exeZip.file('payload.exe', 'binary');
    const exeBuf = await exeZip.generateAsync({ type: 'nodebuffer' });
    await expect(extractZipBuffer(exeBuf, DEFAULT_LIMITS)).rejects.toMatchObject({
      code: 'UNSUPPORTED_FILE_TYPE',
    });

    // Excessive entry count
    const manyZip = new JSZip();
    for (let i = 0; i < 12; i += 1) {
      manyZip.file(`file_${i}.json`, '[]');
    }
    const manyBuf = await manyZip.generateAsync({ type: 'nodebuffer' });
    await expect(extractZipBuffer(manyBuf, DEFAULT_LIMITS)).rejects.toMatchObject({
      code: 'ARCHIVE_LIMIT_EXCEEDED',
    });

    // Archive expansion abuse (highly compressible large JSON exceeding decompressed limit)
    const bombZip = new JSZip();
    const bigPayload = JSON.stringify([{ data: 'A'.repeat(200_000) }]);
    bombZip.file('payments.json', bigPayload);
    const bombBuf = await bombZip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });
    expect(bombBuf.length).toBeLessThan(10_000);

    await expect(
      extractZipBuffer(bombBuf, {
        ...DEFAULT_LIMITS,
        maxJsonBytes: 50_000,
        maxDecompressedBytes: 50_000,
      }),
    ).rejects.toMatchObject({ code: 'ARCHIVE_LIMIT_EXCEEDED' });
  });
});
