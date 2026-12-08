import type { CookieOptions } from 'express';
import type { UserProfile } from '@flowproof/shared';
import { prisma } from '../../config/database';
import { getEnv } from '../../config/env';
import {
  ConflictError,
  UnauthorizedError,
} from '../../middleware/error-handler';
import { signAuthToken } from '../../utils/jwt';
import { hashPassword, verifyPassword } from '../../utils/password';

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthResult {
  user: UserProfile;
  token: string;
}

export function getAuthCookieOptions(): CookieOptions {
  const env = getEnv();
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export function getClearCookieOptions(): CookieOptions {
  const env = getEnv();
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  };
}

export async function registerUser(input: RegisterInput): Promise<AuthResult> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new ConflictError('An account with this email already exists.');
  }

  const passwordHash = await hashPassword(input.password);
  const created = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
    },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
    },
  });

  const user: UserProfile = {
    id: created.id,
    email: created.email,
    name: created.name,
    createdAt: created.createdAt.toISOString(),
  };

  const token = signAuthToken({ sub: user.id, email: user.email });
  return { user, token };
}

export async function loginUser(input: LoginInput): Promise<AuthResult> {
  const found = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true,
      createdAt: true,
    },
  });

  if (!found) {
    throw new UnauthorizedError('Invalid email or password.');
  }

  const valid = await verifyPassword(input.password, found.passwordHash);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password.');
  }

  const user: UserProfile = {
    id: found.id,
    email: found.email,
    name: found.name,
    createdAt: found.createdAt.toISOString(),
  };

  const token = signAuthToken({ sub: user.id, email: user.email });
  return { user, token };
}
