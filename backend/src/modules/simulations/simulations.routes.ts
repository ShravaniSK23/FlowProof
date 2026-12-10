import { Router, type Request, type Response } from 'express';
import { runSimulationRequestSchema, uuidParamSchema } from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import { validateBody } from '../../middleware/validate';
import {
  getSimulationRunById,
  listSimulationRuns,
  listSimulationScenarios,
  runFailureSimulations,
} from './simulations.service';

export const simulationsRouter = Router({ mergeParams: true });

simulationsRouter.use(authenticate);

simulationsRouter.get(
  '/scenarios',
  requireProjectPermission('PROJECT_READ'),
  (_req: Request, res: Response) => {
    res.status(200).json({ scenarios: listSimulationScenarios() });
  },
);

simulationsRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const runs = await listSimulationRuns(req.projectMembership!.projectId);
      res.status(200).json({ runs });
    } catch (err) {
      next(err);
    }
  },
);

simulationsRouter.get(
  '/:simulationId',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.simulationId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid simulation identifier.', [
          { field: 'simulationId', message: 'Must be a valid UUID' },
        ]);
      }

      const run = await getSimulationRunById(
        req.projectMembership!.projectId,
        parsedId.data,
      );
      res.status(200).json({ run });
    } catch (err) {
      next(err);
    }
  },
);

simulationsRouter.post(
  '/',
  requireProjectPermission('SIMULATION_RUN'),
  validateBody(runSimulationRequestSchema),
  async (req: Request, res: Response, next) => {
    try {
      const runs = await runFailureSimulations({
        projectId: req.projectMembership!.projectId,
        datasetId: req.body.datasetId,
        actorId: req.authUser!.id,
        scenarios: req.body.scenarios,
      });
      res.status(201).json({ runs });
    } catch (err) {
      next(err);
    }
  },
);
