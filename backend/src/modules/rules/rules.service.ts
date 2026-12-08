import { randomUUID } from 'node:crypto';
import type {
  IntegrityRuleConfig,
  IssueCategory,
  RuleConditionType,
  RuleOperator,
  SeverityLevel,
} from '@flowproof/shared';
import { prisma } from '../../config/database';
import { PREDEFINED_RULES } from '../../engines/integrity/predefined-rules';
import {
  NotFoundError,
  ValidationError,
} from '../../middleware/error-handler';

function mapRule(row: {
  id: string;
  projectId: string;
  ruleKey: string;
  name: string;
  description: string | null;
  category: string;
  conditionType: string;
  isPredefined: boolean;
  enabled: boolean;
  severity: string;
  sourceService: string | null;
  targetService: string | null;
  sourceField: string | null;
  targetField: string | null;
  operator: string | null;
  thresholdSeconds: number | null;
  expectedBehavior: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}): IntegrityRuleConfig {
  return {
    id: row.id,
    projectId: row.projectId,
    ruleKey: row.ruleKey,
    name: row.name,
    description: row.description,
    category: row.category as IssueCategory,
    conditionType: row.conditionType as RuleConditionType,
    isPredefined: row.isPredefined,
    enabled: row.enabled,
    severity: row.severity as SeverityLevel,
    sourceService: row.sourceService,
    targetService: row.targetService,
    sourceField: row.sourceField,
    targetField: row.targetField,
    operator: row.operator as RuleOperator | null,
    thresholdSeconds: row.thresholdSeconds,
    expectedBehavior: row.expectedBehavior,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function ensurePredefinedRulesForProject(
  projectId: string,
): Promise<void> {
  await prisma.integrityRule.createMany({
    data: PREDEFINED_RULES.map((def) => ({
      projectId,
      ruleKey: def.ruleKey,
      name: def.name,
      description: def.description,
      category: def.category,
      conditionType: def.conditionType,
      isPredefined: true,
      enabled: true,
      severity: def.severity,
      sourceService: def.sourceService,
      targetService: def.targetService,
      sourceField: def.sourceField,
      targetField: def.targetField,
      operator: def.operator,
      thresholdSeconds: def.thresholdSeconds,
      expectedBehavior: def.expectedBehavior,
      version: 1,
    })),
    skipDuplicates: true,
  });
}

export async function listProjectRules(
  projectId: string,
): Promise<IntegrityRuleConfig[]> {
  await ensurePredefinedRulesForProject(projectId);
  const rows = await prisma.integrityRule.findMany({
    where: { projectId },
    orderBy: [{ isPredefined: 'desc' }, { createdAt: 'asc' }],
  });
  return rows.map(mapRule);
}

export interface CreateRuleInput {
  name: string;
  description?: string;
  category: IssueCategory;
  conditionType: 'REQUIRED' | 'UNIQUE' | 'COMPARE' | 'SEQUENCE_DELAY';
  enabled: boolean;
  severity: SeverityLevel;
  sourceService: string;
  targetService?: string;
  sourceField?: string;
  targetField?: string;
  operator: RuleOperator;
  thresholdSeconds?: number;
  expectedBehavior?: string;
}

export async function createCustomRule(
  projectId: string,
  actorId: string,
  input: CreateRuleInput,
): Promise<IntegrityRuleConfig> {
  const slug = input.name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  const ruleKey = `CUSTOM_${slug || 'RULE'}_${randomUUID().slice(0, 6).toUpperCase()}`;

  const created = await prisma.$transaction(async (tx) => {
    const rule = await tx.integrityRule.create({
      data: {
        projectId,
        ruleKey,
        name: input.name,
        description: input.description ?? null,
        category: input.category,
        conditionType: input.conditionType,
        isPredefined: false,
        enabled: input.enabled,
        severity: input.severity,
        sourceService: input.sourceService,
        targetService: input.targetService ?? null,
        sourceField: input.sourceField ?? null,
        targetField: input.targetField ?? null,
        operator: input.operator,
        thresholdSeconds: input.thresholdSeconds ?? null,
        expectedBehavior: input.expectedBehavior ?? null,
        version: 1,
      },
    });

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'RULE_CREATED',
        targetType: 'INTEGRITY_RULE',
        targetId: rule.id,
        metadata: {
          ruleKey: rule.ruleKey,
          name: rule.name,
          severity: rule.severity,
        },
      },
    });

    return rule;
  });

  return mapRule(created);
}

export interface UpdateRuleInput {
  name?: string;
  description?: string | null;
  enabled?: boolean;
  severity?: SeverityLevel;
  sourceService?: string;
  targetService?: string | null;
  sourceField?: string | null;
  targetField?: string | null;
  operator?: RuleOperator;
  thresholdSeconds?: number | null;
  expectedBehavior?: string | null;
}

export async function updateProjectRule(
  projectId: string,
  ruleId: string,
  actorId: string,
  input: UpdateRuleInput,
): Promise<IntegrityRuleConfig> {
  const existing = await prisma.integrityRule.findFirst({
    where: { id: ruleId, projectId },
  });

  if (!existing) {
    throw new NotFoundError('Integrity rule not found.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rule = await tx.integrityRule.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.severity !== undefined ? { severity: input.severity } : {}),
        ...(input.sourceService !== undefined
          ? { sourceService: input.sourceService }
          : {}),
        ...(input.targetService !== undefined
          ? { targetService: input.targetService }
          : {}),
        ...(input.sourceField !== undefined
          ? { sourceField: input.sourceField }
          : {}),
        ...(input.targetField !== undefined
          ? { targetField: input.targetField }
          : {}),
        ...(input.operator !== undefined ? { operator: input.operator } : {}),
        ...(input.thresholdSeconds !== undefined
          ? { thresholdSeconds: input.thresholdSeconds }
          : {}),
        ...(input.expectedBehavior !== undefined
          ? { expectedBehavior: input.expectedBehavior }
          : {}),
        version: { increment: 1 },
      },
    });

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'RULE_UPDATED',
        targetType: 'INTEGRITY_RULE',
        targetId: rule.id,
        metadata: {
          ruleKey: rule.ruleKey,
          version: rule.version,
          updatedFields: Object.keys(input),
        },
      },
    });

    return rule;
  });

  return mapRule(updated);
}

export async function deleteProjectRule(
  projectId: string,
  ruleId: string,
  actorId: string,
): Promise<void> {
  const existing = await prisma.integrityRule.findFirst({
    where: { id: ruleId, projectId },
  });

  if (!existing) {
    throw new NotFoundError('Integrity rule not found.');
  }

  if (existing.isPredefined) {
    throw new ValidationError(
      'Predefined integrity rules cannot be deleted. Disable the rule instead.',
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.integrityRule.delete({
      where: { id: existing.id },
    });

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'RULE_DELETED',
        targetType: 'INTEGRITY_RULE',
        targetId: existing.id,
        metadata: { ruleKey: existing.ruleKey, name: existing.name },
      },
    });
  });
}
