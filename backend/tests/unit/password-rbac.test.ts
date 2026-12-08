import { describe, expect, it } from 'vitest';
import {
  hasProjectPermission,
  ROLE_PERMISSIONS,
  type ProjectPermission,
  type UserRole,
} from '@flowproof/shared';
import { signAuthToken, verifyAuthToken } from '../../src/utils/jwt';
import { hashPassword, verifyPassword } from '../../src/utils/password';

describe('password hashing, JWT, and RBAC helpers', () => {
  it('hashes passwords securely and verifies matching/non-matching inputs', async () => {
    const plain = 'FlowProof!2026';
    const hash = await hashPassword(plain);

    expect(hash).not.toBe(plain);
    expect(hash.startsWith('$2')).toBe(true);
    expect(await verifyPassword(plain, hash)).toBe(true);
    expect(await verifyPassword('WrongPassword123', hash)).toBe(false);
  });

  it('signs and verifies JWT payloads and rejects tampered tokens', () => {
    process.env.JWT_SECRET = 'unit-test-secret-with-at-least-32-chars';
    const token = signAuthToken({
      sub: 'user-123',
      email: 'dev@flowproof.local',
    });

    const decoded = verifyAuthToken(token);
    expect(decoded).toEqual({
      sub: 'user-123',
      email: 'dev@flowproof.local',
    });

    expect(() => verifyAuthToken(`${token}tamper`)).toThrow();
  });

  it('enforces the RBAC permission matrix across all four roles', () => {
    const allPermissions: ProjectPermission[] = [
      'PROJECT_READ',
      'DATASET_UPLOAD',
      'ANALYSIS_RUN',
      'SIMULATION_RUN',
      'ISSUE_INVESTIGATE',
      'RULES_MANAGE',
      'MEMBERS_MANAGE',
      'PROJECT_MANAGE',
      'PROJECT_EXPORT',
      'PROJECT_DELETE',
    ];

    const expected: Record<UserRole, ProjectPermission[]> = {
      PROJECT_OWNER: allPermissions,
      ADMIN: allPermissions.filter((p) => p !== 'PROJECT_DELETE'),
      DEVELOPER: [
        'PROJECT_READ',
        'DATASET_UPLOAD',
        'ANALYSIS_RUN',
        'SIMULATION_RUN',
        'ISSUE_INVESTIGATE',
      ],
      VIEWER: ['PROJECT_READ'],
    };

    (Object.keys(expected) as UserRole[]).forEach((role) => {
      expect(ROLE_PERMISSIONS[role]).toEqual(expected[role]);
      allPermissions.forEach((perm) => {
        expect(hasProjectPermission(role, perm)).toBe(
          expected[role].includes(perm),
        );
      });
    });
  });
});
