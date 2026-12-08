import type { UserProfile, UserRole } from '@flowproof/shared';

declare global {
  namespace Express {
    interface Request {
      authUser?: UserProfile;
      projectMembership?: {
        id: string;
        projectId: string;
        userId: string;
        role: UserRole;
      };
    }
  }
}

export {};
