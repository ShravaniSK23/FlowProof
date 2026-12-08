import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import multer, { MulterError } from 'multer';
import { getEnv } from '../config/env';
import {
  cleanupStagingFiles,
  ensureUploadStorageDirs,
  getStagingDir,
} from '../storage/upload-storage';
import { ValidationError } from './error-handler';

const ALLOWED_EXTENSIONS = new Set(['.zip', '.json']);

function createUploadMiddleware() {
  const env = getEnv();

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureUploadStorageDirs();
      cb(null, getStagingDir());
    },
    filename: (_req, _file, cb) => {
      cb(null, `${randomUUID()}.upload`);
    },
  });

  return multer({
    storage,
    limits: {
      fileSize: env.UPLOAD_MAX_ZIP_BYTES,
      files: env.UPLOAD_MAX_ARCHIVE_ENTRIES,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        cb(
          new ValidationError(
            `Unsupported file type for "${file.originalname}". Only .zip and .json files are accepted.`,
            [
              {
                file: file.originalname,
                message: 'Only .zip and .json files are accepted.',
              },
            ],
          ),
        );
        return;
      }
      cb(null, true);
    },
  });
}

function collectUploadedFiles(req: Request): Express.Multer.File[] {
  if (Array.isArray(req.files)) {
    return req.files;
  }
  if (req.files && typeof req.files === 'object') {
    const collected: Express.Multer.File[] = [];
    for (const group of Object.values(req.files)) {
      if (Array.isArray(group)) {
        collected.push(...group);
      }
    }
    return collected;
  }
  if (req.file) {
    return [req.file];
  }
  return [];
}

export function handleDatasetUpload(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const uploader = createUploadMiddleware().fields([
    { name: 'files', maxCount: 20 },
    { name: 'file', maxCount: 1 },
  ]);

  uploader(req, res, async (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    const uploaded = collectUploadedFiles(req);
    await cleanupStagingFiles(uploaded.map((f) => f.path));

    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        const maxBytes = getEnv().UPLOAD_MAX_ZIP_BYTES;
        next(
          new ValidationError(
            `Uploaded file exceeds the maximum allowed size limit (${maxBytes} bytes).`,
            [
              {
                file: err.field ?? 'file',
                message: `Maximum upload size is ${maxBytes} bytes.`,
              },
            ],
          ),
        );
        return;
      }

      if (err.code === 'LIMIT_FILE_COUNT') {
        next(
          new ValidationError('Too many files uploaded in a single request.'),
        );
        return;
      }

      next(new ValidationError(`Upload error: ${err.message}`));
      return;
    }

    next(err);
  });
}
