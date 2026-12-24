import { describe, expect, it } from 'vitest';
import { MVP_DEFAULTS } from '@flowproof/shared';
import { validateEnv } from '../../src/config/env';

describe('env configuration validation', () => {
  const validRawEnv = {
    NODE_ENV: 'test',
    PORT: '4000',
    CORS_ORIGIN: 'http://localhost:3000',
    DATABASE_URL:
      'postgresql://flowproof:flowproof_dev_password@localhost:5432/flowproof',
    JWT_SECRET: 'test-jwt-secret-with-sufficient-length',
  };

  it('parses valid environment variables and applies MVP defaults', () => {
    const config = validateEnv(validRawEnv);

    expect(config.NODE_ENV).toBe('test');
    expect(config.PORT).toBe(4000);
    expect(config.UPLOAD_MAX_ZIP_BYTES).toBe(MVP_DEFAULTS.MAX_ZIP_BYTES);
    expect(config.UPLOAD_MAX_ARCHIVE_ENTRIES).toBe(
      MVP_DEFAULTS.MAX_ARCHIVE_ENTRIES,
    );
  });

  it('rejects missing DATABASE_URL cleanly', () => {
    expect(() =>
      validateEnv({
        ...validRawEnv,
        DATABASE_URL: '',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects short JWT_SECRET cleanly', () => {
    expect(() =>
      validateEnv({
        ...validRawEnv,
        JWT_SECRET: 'short',
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('rejects placeholder or dev JWT_SECRET in production mode', () => {
    expect(() =>
      validateEnv({
        ...validRawEnv,
        NODE_ENV: 'production',
        JWT_SECRET: 'flowproof-local-dev-secret-change-this-before-use-2026',
      }),
    ).toThrow(/JWT_SECRET/);
  });
});
