import { Router, type Request, type Response } from 'express';
import { authenticate } from '../../middleware/authenticate';

export const usersRouter = Router();

usersRouter.get('/me', authenticate, (req: Request, res: Response) => {
  res.status(200).json({ user: req.authUser });
});
