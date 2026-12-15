import { Router, type Request, type Response } from 'express';
import {
  applyFieldMappingRequestSchema,
  uuidParamSchema,
} from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import { handleDatasetUpload } from '../../middleware/upload-limits';
import { validateBody } from '../../middleware/validate';
import {
  deleteDatasetCompletely,
  deleteDatasetUploadFiles,
  getDatasetById,
  getFieldMappingPreview,
  listDatasets,
  normaliseAndPersistDataset,
  processAndCreateDataset,
} from './datasets.service';

export const datasetsRouter = Router({ mergeParams: true });

datasetsRouter.use(authenticate);

function extractMulterFiles(req: Request): Express.Multer.File[] {
  if (Array.isArray(req.files)) {
    return req.files;
  }
  if (req.files && typeof req.files === 'object') {
    const out: Express.Multer.File[] = [];
    for (const group of Object.values(req.files)) {
      if (Array.isArray(group)) {
        out.push(...group);
      }
    }
    return out;
  }
  if (req.file) {
    return [req.file];
  }
  return [];
}

datasetsRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const datasets = await listDatasets(req.projectMembership!.projectId);
      res.status(200).json({ datasets });
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.get(
  '/:datasetId',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.datasetId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid dataset identifier.', [
          { field: 'datasetId', message: 'Must be a valid UUID' },
        ]);
      }

      const dataset = await getDatasetById(
        req.projectMembership!.projectId,
        parsedId.data,
      );
      res.status(200).json({ dataset });
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.post(
  '/',
  requireProjectPermission('DATASET_UPLOAD'),
  handleDatasetUpload,
  async (req: Request, res: Response, next) => {
    try {
      const files = extractMulterFiles(req);
      const rawName =
        typeof req.body?.name === 'string' ? req.body.name : undefined;
      const allowUnmapped =
        req.body?.allowUnmappedFields === 'true' ||
        req.body?.allowUnmappedFields === true;

      const dataset = await processAndCreateDataset({
        projectId: req.projectMembership!.projectId,
        userId: req.authUser!.id,
        stagedFiles: files.map((f) => ({
          originalname: f.originalname,
          path: f.path,
          size: f.size,
        })),
        datasetName: rawName,
        allowUnmappedFields: allowUnmapped,
      });

      res.status(201).json({ dataset });
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.get(
  '/:datasetId/mapping-preview',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.datasetId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid dataset identifier.', [
          { field: 'datasetId', message: 'Must be a valid UUID' },
        ]);
      }

      const preview = await getFieldMappingPreview(
        req.projectMembership!.projectId,
        parsedId.data,
      );
      res.status(200).json(preview);
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.post(
  '/:datasetId/mapping-preview',
  requireProjectPermission('DATASET_UPLOAD'),
  validateBody(applyFieldMappingRequestSchema),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.datasetId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid dataset identifier.', [
          { field: 'datasetId', message: 'Must be a valid UUID' },
        ]);
      }

      const preview = await getFieldMappingPreview(
        req.projectMembership!.projectId,
        parsedId.data,
        req.body.mapping,
        req.body.defaultCurrency,
      );
      res.status(200).json(preview);
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.post(
  '/:datasetId/normalise',
  requireProjectPermission('DATASET_UPLOAD'),
  validateBody(applyFieldMappingRequestSchema),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.datasetId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid dataset identifier.', [
          { field: 'datasetId', message: 'Must be a valid UUID' },
        ]);
      }

      const result = await normaliseAndPersistDataset(
        req.projectMembership!.projectId,
        parsedId.data,
        req.authUser!.id,
        req.body.mapping,
        req.body.defaultCurrency,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.delete(
  '/:datasetId/uploads',
  requireProjectPermission('PROJECT_MANAGE'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.datasetId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid dataset identifier.');
      }
      const dataset = await deleteDatasetUploadFiles(
        req.projectMembership!.projectId,
        parsedId.data,
        req.authUser!.id,
      );
      res.status(200).json({ dataset });
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.delete(
  '/:datasetId',
  requireProjectPermission('PROJECT_MANAGE'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.datasetId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid dataset identifier.');
      }
      await deleteDatasetCompletely(
        req.projectMembership!.projectId,
        parsedId.data,
        req.authUser!.id,
      );
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);
