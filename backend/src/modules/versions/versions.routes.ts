import { Router, type Request, type Response } from 'express';
import {
  analyzeVersionRequestSchema,
  compareVersionsQuerySchema,
  createProjectVersionSchema,
  uuidParamSchema,
} from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import { handleDatasetUpload } from '../../middleware/upload-limits';
import { validateBody } from '../../middleware/validate';
import { cleanupStagingFiles } from '../../storage/upload-storage';
import {
  analyzeProjectVersion,
  compareProjectVersions,
  createProjectVersion,
  getProjectVersionDetail,
  listProjectVersions,
} from './versions.service';

export const versionsRouter = Router({ mergeParams: true });

versionsRouter.use(authenticate);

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

versionsRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const versions = await listProjectVersions(
        req.projectMembership!.projectId,
      );
      res.status(200).json({ versions });
    } catch (err) {
      next(err);
    }
  },
);

versionsRouter.get(
  '/compare',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const query = compareVersionsQuerySchema.parse(req.query);
      const comparison = await compareProjectVersions({
        projectId: req.projectMembership!.projectId,
        baseVersionId: query.baseVersionId,
        targetVersionId: query.targetVersionId,
        baseRunId: query.baseRunId,
        targetRunId: query.targetRunId,
      });
      res.status(200).json(comparison);
    } catch (err) {
      next(err);
    }
  },
);

versionsRouter.get(
  '/:versionId',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.versionId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid version identifier.', [
          { field: 'versionId', message: 'Must be a valid UUID' },
        ]);
      }

      const version = await getProjectVersionDetail(
        req.projectMembership!.projectId,
        parsedId.data,
      );
      res.status(200).json({ version });
    } catch (err) {
      next(err);
    }
  },
);

versionsRouter.post(
  '/',
  requireProjectPermission('DATASET_UPLOAD'),
  handleDatasetUpload,
  async (req: Request, res: Response, next) => {
    const files = extractMulterFiles(req);
    const stagingPaths = files.map((f) => f.path);

    try {
      let parsedReleaseDetails: Record<string, unknown> | undefined;
      if (
        typeof req.body?.releaseDetails === 'string' &&
        req.body.releaseDetails.trim().length > 0
      ) {
        try {
          const decoded: unknown = JSON.parse(req.body.releaseDetails);
          if (
            !decoded ||
            typeof decoded !== 'object' ||
            Array.isArray(decoded)
          ) {
            throw new ValidationError(
              'releaseDetails must be a JSON object.',
              [{ field: 'releaseDetails', message: 'Must be a JSON object' }],
            );
          }
          parsedReleaseDetails = decoded as Record<string, unknown>;
        } catch (err) {
          if (err instanceof ValidationError) throw err;
          throw new ValidationError('Invalid releaseDetails JSON.', [
            { field: 'releaseDetails', message: 'Invalid JSON syntax' },
          ]);
        }
      }

      const allowUnmapped =
        req.body?.allowUnmappedFields === 'true' ||
        req.body?.allowUnmappedFields === true;

      const parsedMeta = createProjectVersionSchema.parse({
        versionNumber: req.body?.versionNumber,
        releaseTitle:
          typeof req.body?.releaseTitle === 'string' &&
          req.body.releaseTitle.trim()
            ? req.body.releaseTitle
            : undefined,
        releaseNotes:
          typeof req.body?.releaseNotes === 'string' &&
          req.body.releaseNotes.trim()
            ? req.body.releaseNotes
            : undefined,
        releaseTag:
          typeof req.body?.releaseTag === 'string' && req.body.releaseTag.trim()
            ? req.body.releaseTag
            : undefined,
        releaseDetails: parsedReleaseDetails,
        parentVersionId:
          typeof req.body?.parentVersionId === 'string' &&
          req.body.parentVersionId.trim()
            ? req.body.parentVersionId.trim()
            : undefined,
        datasetName:
          typeof req.body?.datasetName === 'string' &&
          req.body.datasetName.trim()
            ? req.body.datasetName
            : undefined,
        allowUnmappedFields: allowUnmapped,
      });

      const version = await createProjectVersion({
        projectId: req.projectMembership!.projectId,
        userId: req.authUser!.id,
        stagedFiles: files.map((f) => ({
          originalname: f.originalname,
          path: f.path,
          size: f.size,
        })),
        versionNumber: parsedMeta.versionNumber,
        releaseTitle: parsedMeta.releaseTitle,
        releaseNotes: parsedMeta.releaseNotes,
        releaseTag: parsedMeta.releaseTag,
        releaseDetails: parsedMeta.releaseDetails,
        parentVersionId: parsedMeta.parentVersionId,
        datasetName: parsedMeta.datasetName,
        allowUnmappedFields: parsedMeta.allowUnmappedFields,
      });

      res.status(201).json({ version });
    } catch (err) {
      await cleanupStagingFiles(stagingPaths);
      next(err);
    }
  },
);

versionsRouter.post(
  '/:versionId/analyze',
  requireProjectPermission('ANALYSIS_RUN'),
  validateBody(analyzeVersionRequestSchema),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.versionId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid version identifier.', [
          { field: 'versionId', message: 'Must be a valid UUID' },
        ]);
      }

      const result = await analyzeProjectVersion({
        projectId: req.projectMembership!.projectId,
        versionId: parsedId.data,
        actorId: req.authUser!.id,
        ruleIds: req.body?.ruleIds,
      });

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);
