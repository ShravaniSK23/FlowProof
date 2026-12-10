import type {
  DetectedIssueSummary,
  IntegrityRuleConfig,
  IssueCategory,
  IssueDetailResponse,
  IssueStatus,
  PaginatedIssuesResponse,
  RuleConditionType,
  RuleOperator,
  SeverityLevel,
} from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { buildExpectedActualDiff } from '../../engines/evidence/timeline-builder';
import { NotFoundError } from '../../middleware/error-handler';
import { getTransactionTimeline } from '../transactions/transactions.service';

export interface ListIssuesFilter {
  projectId: string;
  severity?: SeverityLevel;
  status?: IssueStatus;
  category?: IssueCategory;
  analysisRunId?: string;
  transactionId?: string;
  page: number;
  limit: number;
}

function mapIssueRow(row: {
  id: string;
  issueCode: string;
  projectId: string;
  analysisRunId: string;
  ruleId: string | null;
  ruleKey: string;
  transactionId: string;
  affectedServices: string[];
  category: string;
  severity: string;
  status: string;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  detectedAt: Date;
  resolvedAt: Date | null;
  evidence?: Array<{
    id: string;
    transactionRecordId: string | null;
    serviceName: string;
    violatingFields: string[];
    recordSnapshot: unknown;
  }>;
}): DetectedIssueSummary {
  return {
    id: row.id,
    issueCode: row.issueCode,
    projectId: row.projectId,
    analysisRunId: row.analysisRunId,
    ruleId: row.ruleId,
    ruleKey: row.ruleKey,
    transactionId: row.transactionId,
    affectedServices: row.affectedServices,
    category: row.category as IssueCategory,
    severity: row.severity as SeverityLevel,
    status: row.status as IssueStatus,
    title: row.title,
    description: row.description,
    expectedBehavior: row.expectedBehavior,
    actualBehavior: row.actualBehavior,
    detectedAt: row.detectedAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    ...(row.evidence
      ? {
          evidence: row.evidence.map((ev) => ({
            id: ev.id,
            transactionRecordId: ev.transactionRecordId,
            serviceName: ev.serviceName,
            violatingFields: ev.violatingFields,
            recordSnapshot:
              ev.recordSnapshot &&
              typeof ev.recordSnapshot === 'object' &&
              !Array.isArray(ev.recordSnapshot)
                ? (ev.recordSnapshot as Record<string, unknown>)
                : {},
          })),
        }
      : {}),
  };
}

export async function listProjectIssues(
  filter: ListIssuesFilter,
): Promise<PaginatedIssuesResponse> {
  const where: Prisma.IssueWhereInput = {
    projectId: filter.projectId,
    ...(filter.severity ? { severity: filter.severity } : {}),
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.category ? { category: filter.category } : {}),
    ...(filter.analysisRunId ? { analysisRunId: filter.analysisRunId } : {}),
    ...(filter.transactionId
      ? { transactionId: { contains: filter.transactionId, mode: 'insensitive' } }
      : {}),
  };

  const skip = (filter.page - 1) * filter.limit;
  const [rows, total] = await Promise.all([
    prisma.issue.findMany({
      where,
      include: { evidence: true },
      orderBy: [{ detectedAt: 'desc' }, { issueCode: 'desc' }],
      skip,
      take: filter.limit,
    }),
    prisma.issue.count({ where }),
  ]);

  return {
    items: rows.map(mapIssueRow),
    total,
    page: filter.page,
    limit: filter.limit,
  };
}

export async function getIssueDetail(
  projectId: string,
  issueId: string,
): Promise<IssueDetailResponse> {
  const row = await prisma.issue.findFirst({
    where: { id: issueId, projectId },
    include: {
      evidence: true,
      rule: true,
      analysisRun: { select: { datasetId: true } },
    },
  });

  if (!row) {
    throw new NotFoundError('Issue not found.');
  }

  const issue = mapIssueRow(row);
  const diff = buildExpectedActualDiff(issue);

  const violatedRule: IntegrityRuleConfig | null = row.rule
    ? {
        id: row.rule.id,
        projectId: row.rule.projectId,
        ruleKey: row.rule.ruleKey,
        name: row.rule.name,
        description: row.rule.description,
        category: row.rule.category as IssueCategory,
        conditionType: row.rule.conditionType as RuleConditionType,
        isPredefined: row.rule.isPredefined,
        enabled: row.rule.enabled,
        severity: row.rule.severity as SeverityLevel,
        sourceService: row.rule.sourceService,
        targetService: row.rule.targetService,
        sourceField: row.rule.sourceField,
        targetField: row.rule.targetField,
        operator: row.rule.operator as RuleOperator | null,
        thresholdSeconds: row.rule.thresholdSeconds,
        expectedBehavior: row.rule.expectedBehavior,
        version: row.rule.version,
        createdAt: row.rule.createdAt.toISOString(),
        updatedAt: row.rule.updatedAt.toISOString(),
      }
    : null;

  const timelineResp = await getTransactionTimeline(
    projectId,
    row.transactionId,
    row.analysisRun.datasetId,
  );

  return {
    issue,
    violatedRule,
    diff,
    timeline: timelineResp.events,
  };
}
