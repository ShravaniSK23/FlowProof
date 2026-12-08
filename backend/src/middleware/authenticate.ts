import type { NextFunction, Request, Response } from 'express';
import { AUTH_COOKIE_NAME } from '@flowproof/shared';
import { prisma } from '../config/database';
import { verifyAuthToken } from '../utils/jwt';
import { UnauthorizedError } from './error-handler';

function extractToken(req: Request): string | null {
  const cookieToken = (req.cookies as Record<string, unknown> | undefined)?.[
    AUTH_COOKIE_NAME
  ];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }

  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer.length > 0) {
      return bearer;
    }
  }

  return null;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new UnauthorizedError('Authentication is required.');
    }

    const payload = verifyAuthToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedError('Authenticated user account not found.');
    }

    req.authUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt.toISOString(),
    };
    next();
  } catch (err) {
    next(err);
  }
}
