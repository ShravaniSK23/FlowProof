import jwt, { type SignOptions } from 'jsonwebtoken';
import { getEnv } from '../config/env';
import { UnauthorizedError } from '../middleware/error-handler';

export interface AuthTokenPayload {
  sub: string;
  email: string;
}

export function signAuthToken(payload: AuthTokenPayload): string {
  const env = getEnv();
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      typeof decoded.sub === 'string' &&
      typeof decoded.email === 'string'
    ) {
      return { sub: decoded.sub, email: decoded.email };
    }
    throw new UnauthorizedError('Invalid authentication token.');
  } catch {
    throw new UnauthorizedError('Invalid or expired authentication token.');
  }
}
