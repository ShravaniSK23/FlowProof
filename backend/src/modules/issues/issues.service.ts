import type {
  DetectedIssueSummary,
  IntegrityRuleConfig,
  InvestigationNoteItem,
  IssueCategory,
  IssueDetailResponse,
  IssueHistoryItem,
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
  datasetId?: string;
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
    ...(filter.datasetId
      ? { analysisRun: { datasetId: filter.datasetId } }
      : {}),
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

function mapNoteRow(row: {
  id: string;
  issueId: string;
  projectId: string;
  authorId: string | null;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  author?: { name: string; email: string } | null;
}): InvestigationNoteItem {
  return {
    id: row.id,
    issueId: row.issueId,
    projectId: row.projectId,
    authorId: row.authorId,
    authorName: row.author?.name ?? null,
    authorEmail: row.author?.email ?? null,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function summarizeAuditEventForIssue(
  action: string,
  meta: Record<string, unknown> | null,
  issueCode: string,
): string {
  switch (action) {
    case 'ISSUE_STATUS_UPDATED': {
      const from = typeof meta?.fromStatus === 'string' ? meta.fromStatus : '—';
      const to = typeof meta?.toStatus === 'string' ? meta.toStatus : '—';
      return `Status changed from ${from} to ${to}`;
    }
    case 'ISSUE_NOTE_ADDED':
      return 'Investigation note added';
    case 'ISSUE_NOTE_UPDATED':
      return 'Investigation note updated';
    case 'ISSUE_NOTE_DELETED':
      return 'Investigation note deleted';
    case 'ISSUES_VERIFIED_RESOLVED':
      return `${issueCode} automatically verified and marked RESOLVED on re-run`;
    case 'ISSUES_REOPENED':
      return `${issueCode} automatically REOPENED on re-run after recurring detection`;
    default:
      return action;
  }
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
      analysisRun: {
        select: {
          id: true,
          datasetId: true,
          triggeredBy: { select: { id: true, name: true } },
        },
      },
      notes: {
        include: { author: { select: { name: true, email: true } } },
        orderBy: { createdAt: 'asc' },
      },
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

  const [timelineResp, auditRows] = await Promise.all([
    getTransactionTimeline(projectId, row.transactionId, row.analysisRun.datasetId),
    prisma.auditEvent.findMany({
      where: {
        projectId,
        OR: [
          { targetType: 'ISSUE', targetId: row.id },
          { action: { in: ['ISSUES_VERIFIED_RESOLVED', 'ISSUES_REOPENED'] } },
        ],
      },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const history: IssueHistoryItem[] = [
    {
      id: `detected-${row.id}`,
      action: 'ISSUE_DETECTED',
      actorId: row.analysisRun.triggeredBy?.id ?? null,
      actorName: row.analysisRun.triggeredBy?.name ?? 'System',
      timestamp: row.detectedAt.toISOString(),
      summary: `${row.issueCode} detected in analysis run (${row.analysisRun.id.slice(0, 8)})`,
      metadata: {
        analysisRunId: row.analysisRun.id,
        severity: row.severity,
      },
    },
  ];

  for (const ev of auditRows) {
    const meta =
      ev.metadata && typeof ev.metadata === 'object' && !Array.isArray(ev.metadata)
        ? (ev.metadata as Record<string, unknown>)
        : null;

    if (
      ev.action === 'ISSUES_VERIFIED_RESOLVED' ||
      ev.action === 'ISSUES_REOPENED'
    ) {
      const idKey =
        ev.action === 'ISSUES_VERIFIED_RESOLVED'
          ? 'resolvedIssueIds'
          : 'reopenedIssueIds';
      const codeKey =
        ev.action === 'ISSUES_VERIFIED_RESOLVED'
          ? 'resolvedIssueCodes'
          : 'reopenedIssueCodes';
      const ids = Array.isArray(meta?.[idKey]) ? (meta[idKey] as unknown[]) : [];
      const codes = Array.isArray(meta?.[codeKey])
        ? (meta[codeKey] as unknown[])
        : [];
      if (!ids.includes(row.id) && !codes.includes(row.issueCode)) {
        continue;
      }
    }

    history.push({
      id: ev.id,
      action: ev.action,
      actorId: ev.actorId,
      actorName: ev.actor?.name ?? null,
      timestamp: ev.createdAt.toISOString(),
      summary: summarizeAuditEventForIssue(ev.action, meta, row.issueCode),
      metadata: meta,
    });
  }

  history.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  return {
    issue,
    violatedRule,
    diff,
    timeline: timelineResp.events,
    notes: row.notes.map(mapNoteRow),
    history,
  };
}

export async function updateIssueStatus(input: {
  projectId: string;
  issueId: string;
  actorId: string;
  status: IssueStatus;
  comment?: string;
}): Promise<DetectedIssueSummary> {
  const existing = await prisma.issue.findFirst({
    where: { id: input.issueId, projectId: input.projectId },
  });
  if (!existing) {
    throw new NotFoundError('Issue not found.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.issue.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        resolvedAt: input.status === 'RESOLVED' ? new Date() : null,
      },
      include: { evidence: true },
    });

    await tx.auditEvent.create({
      data: {
        projectId: input.projectId,
        actorId: input.actorId,
        action: 'ISSUE_STATUS_UPDATED',
        targetType: 'ISSUE',
        targetId: row.id,
        metadata: {
          issueCode: row.issueCode,
          fromStatus: existing.status,
          toStatus: input.status,
          ...(input.comment ? { comment: input.comment } : {}),
        },
      },
    });

    return row;
  });

  return mapIssueRow(updated);
}

export async function listIssueNotes(
  projectId: string,
  issueId: string,
): Promise<InvestigationNoteItem[]> {
  const issue = await prisma.issue.findFirst({
    where: { id: issueId, projectId },
    select: { id: true },
  });
  if (!issue) {
    throw new NotFoundError('Issue not found.');
  }

  const rows = await prisma.investigationNote.findMany({
    where: { projectId, issueId },
    include: { author: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'asc' },
  });

  return rows.map(mapNoteRow);
}

export async function createIssueNote(input: {
  projectId: string;
  issueId: string;
  actorId: string;
  content: string;
}): Promise<InvestigationNoteItem> {
  const issue = await prisma.issue.findFirst({
    where: { id: input.issueId, projectId: input.projectId },
    select: { id: true, issueCode: true },
  });
  if (!issue) {
    throw new NotFoundError('Issue not found.');
  }

  const created = await prisma.$transaction(async (tx) => {
    const note = await tx.investigationNote.create({
      data: {
        projectId: input.projectId,
        issueId: issue.id,
        authorId: input.actorId,
        content: input.content,
      },
      include: { author: { select: { name: true, email: true } } },
    });

    await tx.auditEvent.create({
      data: {
        projectId: input.projectId,
        actorId: input.actorId,
        action: 'ISSUE_NOTE_ADDED',
        targetType: 'ISSUE',
        targetId: issue.id,
        metadata: {
          issueCode: issue.issueCode,
          noteId: note.id,
        },
      },
    });

    return note;
  });

  return mapNoteRow(created);
}

export async function updateIssueNote(input: {
  projectId: string;
  issueId: string;
  noteId: string;
  actorId: string;
  content: string;
}): Promise<InvestigationNoteItem> {
  const existing = await prisma.investigationNote.findFirst({
    where: {
      id: input.noteId,
      issueId: input.issueId,
      projectId: input.projectId,
    },
    include: { issue: { select: { issueCode: true } } },
  });
  if (!existing) {
    throw new NotFoundError('Investigation note not found.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const note = await tx.investigationNote.update({
      where: { id: existing.id },
      data: { content: input.content },
      include: { author: { select: { name: true, email: true } } },
    });

    await tx.auditEvent.create({
      data: {
        projectId: input.projectId,
        actorId: input.actorId,
        action: 'ISSUE_NOTE_UPDATED',
        targetType: 'ISSUE',
        targetId: input.issueId,
        metadata: {
          issueCode: existing.issue.issueCode,
          noteId: note.id,
        },
      },
    });

    return note;
  });

  return mapNoteRow(updated);
}

export async function deleteIssueNote(input: {
  projectId: string;
  issueId: string;
  noteId: string;
  actorId: string;
}): Promise<void> {
  const existing = await prisma.investigationNote.findFirst({
    where: {
      id: input.noteId,
      issueId: input.issueId,
      projectId: input.projectId,
    },
    include: { issue: { select: { issueCode: true } } },
  });
  if (!existing) {
    throw new NotFoundError('Investigation note not found.');
  }

  await prisma.$transaction(async (tx) => {
    await tx.investigationNote.delete({ where: { id: existing.id } });
    await tx.auditEvent.create({
      data: {
        projectId: input.projectId,
        actorId: input.actorId,
        action: 'ISSUE_NOTE_DELETED',
        targetType: 'ISSUE',
        targetId: input.issueId,
        metadata: {
          issueCode: existing.issue.issueCode,
          noteId: existing.id,
        },
      },
    });
  });
}
