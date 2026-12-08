import { Router, type Request, type Response } from 'express';
import {
  AUTH_COOKIE_NAME,
  loginSchema,
  registerSchema,
} from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { validateBody } from '../../middleware/validate';
import {
  getAuthCookieOptions,
  getClearCookieOptions,
  loginUser,
  registerUser,
} from './auth.service';

export const authRouter = Router();

authRouter.post(
  '/register',
  validateBody(registerSchema),
  async (req: Request, res: Response, next) => {
    try {
      const result = await registerUser(req.body);
      res.cookie(AUTH_COOKIE_NAME, result.token, getAuthCookieOptions());
      res.status(201).json({ user: result.user });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/login',
  validateBody(loginSchema),
  async (req: Request, res: Response, next) => {
    try {
      const result = await loginUser(req.body);
      res.cookie(AUTH_COOKIE_NAME, result.token, getAuthCookieOptions());
      res.status(200).json({ user: result.user });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie(AUTH_COOKIE_NAME, getClearCookieOptions());
  res.status(200).json({ ok: true });
});

authRouter.get('/me', authenticate, (req: Request, res: Response) => {
  res.status(200).json({ user: req.authUser });
});
