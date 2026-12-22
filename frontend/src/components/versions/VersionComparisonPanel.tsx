'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  FileDiff,
  HelpCircle,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  ISSUE_CATEGORY_LABELS,
  type ProjectVersionSummary,
  type VersionComparisonResponse,
} from '@flowproof/shared';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  Select,
  SeverityBadge,
  StatusBadge,
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { ApiClientError, versionsApi } from '@/services/api-client';

type DiffTab =
  | 'all'
  | 'resolved'
  | 'unverified'
  | 'persistent'
  | 'newlyDetected'
  | 'changed';

export interface VersionComparisonPanelProps {
  projectId: string;
  analysedVersions: ProjectVersionSummary[];
  baseVersionId: string;
  targetVersionId: string;
  onBaseVersionChange: (id: string) => void;
  onTargetVersionChange: (id: string) => void;
}

export function VersionComparisonPanel({
  projectId,
  analysedVersions,
  baseVersionId,
  targetVersionId,
  onBaseVersionChange,
  onTargetVersionChange,
}: VersionComparisonPanelProps) {
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [comparison, setComparison] =
    useState<VersionComparisonResponse | null>(null);
  const [diffTab, setDiffTab] = useState<DiffTab>('all');

  const runComparison = useCallback(
    async (baseId: string, targetId: string) => {
      if (!baseId || !targetId || baseId === targetId) return;
      setComparing(true);
      setCompareError(null);
      try {
        const res = await versionsApi.compare(projectId, {
          baseVersionId: baseId,
          targetVersionId: targetId,
        });
        setComparison(res);
      } catch (err) {
        setComparison(null);
        setCompareError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to compare selected versions.',
        );
      } finally {
        setComparing(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    if (
      baseVersionId &&
      targetVersionId &&
      baseVersionId !== targetVersionId &&
      analysedVersions.some((v) => v.id === baseVersionId) &&
      analysedVersions.some((v) => v.id === targetVersionId)
    ) {
      void runComparison(baseVersionId, targetVersionId);
    } else {
      setComparison(null);
    }
  }, [baseVersionId, targetVersionId, analysedVersions, runComparison]);

  if (analysedVersions.length < 2) {
    return (
      <EmptyState
        icon={<ArrowLeftRight size={20} strokeWidth={1.75} />}
        title="At least two analysed versions required"
        description="Upload and run integrity analysis on two version snapshots to compare resolved, persistent, changed, and newly detected findings."
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Compare version snapshots</CardTitle>
            <p className="mt-0.5 text-[13px] text-muted">
              Matches issues logically across versions (rule, transaction, and
              category) and verifies missing findings against target records.
            </p>
          </div>
        </CardHeader>

        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-[220px] flex-1">
            <Select
              label="Base version (before)"
              value={baseVersionId}
              onChange={(e) => onBaseVersionChange(e.target.value)}
              options={analysedVersions.map((v) => ({
                value: v.id,
                label: `v${v.versionNumber} (${v.latestRun?.issuesFound ?? 0} issues)`,
              }))}
            />
          </div>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Swap versions"
            onClick={() => {
              const prevBase = baseVersionId;
              onBaseVersionChange(targetVersionId);
              onTargetVersionChange(prevBase);
            }}
          >
            <ArrowLeftRight size={15} strokeWidth={1.75} />
            <span>Swap</span>
          </Button>
          <div className="min-w-[220px] flex-1">
            <Select
              label="Target version (after)"
              value={targetVersionId}
              onChange={(e) => onTargetVersionChange(e.target.value)}
              options={analysedVersions.map((v) => ({
                value: v.id,
                label: `v${v.versionNumber} (${v.latestRun?.issuesFound ?? 0} issues)`,
              }))}
            />
          </div>
          <Button
            size="sm"
            disabled={
              comparing ||
              !baseVersionId ||
              !targetVersionId ||
              baseVersionId === targetVersionId
            }
            onClick={() => void runComparison(baseVersionId, targetVersionId)}
          >
            {comparing ? 'Comparing...' : 'Compare'}
          </Button>
        </div>

        {baseVersionId && targetVersionId && baseVersionId === targetVersionId ? (
          <p className="mt-3 text-[13px] text-status-open">
            Select two different versions to compare.
          </p>
        ) : null}
      </Card>

      {compareError ? (
        <div
          role="alert"
          className="rounded-card border border-status-open bg-status-open-bg p-4 text-[13px] text-status-open"
        >
          {compareError}
        </div>
      ) : null}

      {comparison ? (
        <div className="flex flex-col gap-5">
          {comparison.ruleChanges.length > 0 ? (
            <div className="rounded-card border border-severity-medium bg-severity-medium-bg p-4 text-[13px]">
              <div className="mb-1.5 flex items-center gap-2 font-semibold text-severity-medium">
                <AlertTriangle size={16} strokeWidth={1.75} />
                <span>
                  Integrity rule configuration changed between v
                  {comparison.baseVersion.versionNumber} and v
                  {comparison.targetVersion.versionNumber}
                </span>
              </div>
              <ul className="list-disc space-y-0.5 pl-5 text-text">
                {comparison.ruleChanges.map((rc) => (
                  <li key={`${rc.ruleKey}-${rc.changeType}`}>
                    <span className="font-mono font-semibold">{rc.name}</span> (
                    {rc.changeType}): {rc.details}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Card className="p-3.5">
              <p className="text-[12px] text-muted">Resolved (verified)</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-status-resolved tabular-nums">
                {comparison.summary.resolvedCount}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[12px] text-muted">Unverified missing</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-severity-medium tabular-nums">
                {comparison.summary.unverifiedMissingCount}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[12px] text-muted">Persistent</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-text tabular-nums">
                {comparison.summary.persistentCount}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[12px] text-muted">Newly detected</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-status-open tabular-nums">
                {comparison.summary.newlyDetectedCount}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[12px] text-muted">Changed</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-brand-600 tabular-nums">
                {comparison.summary.changedCount}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[12px] text-muted">Pass rate delta</p>
              <p
                className={cn(
                  'mt-1 font-mono text-[20px] font-semibold tabular-nums',
                  comparison.summary.passRateDelta >= 0
                    ? 'text-status-resolved'
                    : 'text-status-open',
                )}
              >
                {comparison.summary.passRateDelta >= 0 ? '+' : ''}
                {comparison.summary.passRateDelta}%
              </p>
              <p className="font-mono text-[11px] text-muted tabular-nums">
                {comparison.summary.basePassRate}% →{' '}
                {comparison.summary.targetPassRate}%
              </p>
            </Card>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-2.5 text-[13px]">
            <span className="font-medium text-text">
              Transaction coverage: v{comparison.baseVersion.versionNumber} (
              {comparison.transactionDelta.baseTransactionCount}) vs v
              {comparison.targetVersion.versionNumber} (
              {comparison.transactionDelta.targetTransactionCount})
            </span>
            <div className="flex flex-wrap gap-3 font-mono text-[12px] text-muted tabular-nums">
              <span>Common: {comparison.transactionDelta.commonCount}</span>
              <span>Added: +{comparison.transactionDelta.addedCount}</span>
              <span>Removed: -{comparison.transactionDelta.removedCount}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all' as const, label: 'All findings' },
              {
                id: 'resolved' as const,
                label: `Resolved (${comparison.summary.resolvedCount})`,
              },
              {
                id: 'unverified' as const,
                label: `Unverified missing (${comparison.summary.unverifiedMissingCount})`,
              },
              {
                id: 'persistent' as const,
                label: `Persistent (${comparison.summary.persistentCount})`,
              },
              {
                id: 'newlyDetected' as const,
                label: `Newly detected (${comparison.summary.newlyDetectedCount})`,
              },
              {
                id: 'changed' as const,
                label: `Changed (${comparison.summary.changedCount})`,
              },
            ].map((tab) => (
              <Button
                key={tab.id}
                variant={diffTab === tab.id ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setDiffTab(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>

          {(diffTab === 'all' || diffTab === 'resolved') &&
          comparison.resolvedIssues.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    size={18}
                    strokeWidth={1.75}
                    className="text-status-resolved"
                  />
                  <CardTitle>
                    Resolved issues ({comparison.resolvedIssues.length})
                  </CardTitle>
                </div>
              </CardHeader>
              <div className="flex flex-col gap-3">
                {comparison.resolvedIssues.map((item) => (
                  <div
                    key={item.logicalKey}
                    className="rounded-control border border-border bg-bg p-3.5 text-[13px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={item.issue.severity} />
                        <span className="font-semibold text-text">
                          {item.issue.title}
                        </span>
                        <Badge className="bg-status-resolved-bg text-status-resolved">
                          Verified passed in v
                          {comparison.targetVersion.versionNumber}
                        </Badge>
                        {item.ruleConfigChanged ? (
                          <Badge className="bg-severity-medium-bg text-severity-medium">
                            Rule changed: {item.ruleChangeSummary}
                          </Badge>
                        ) : null}
                      </div>
                      <Link
                        href={`/projects/${projectId}/issues/${item.issue.issueId}`}
                        className="font-mono text-[12px] text-brand-600 hover:underline"
                      >
                        Base {item.issue.issueCode}
                      </Link>
                    </div>
                    <p className="mt-1 text-muted">{item.issue.description}</p>
                    <div className="mt-2 flex flex-wrap gap-3 font-mono text-[12px] text-muted">
                      <span>
                        TXN:{' '}
                        <Link
                          href={`/projects/${projectId}/transactions?transactionId=${encodeURIComponent(item.issue.transactionId)}&datasetId=${comparison.targetVersion.datasetId}`}
                          className="text-brand-600 hover:underline"
                        >
                          {item.issue.transactionId}
                        </Link>
                      </span>
                      <span>
                        Category: {ISSUE_CATEGORY_LABELS[item.issue.category]}
                      </span>
                      <span>Key: {item.logicalKey}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {(diffTab === 'all' || diffTab === 'unverified') &&
          comparison.unverifiedMissingIssues.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <HelpCircle
                    size={18}
                    strokeWidth={1.75}
                    className="text-severity-medium"
                  />
                  <CardTitle>
                    Unverified missing findings (
                    {comparison.unverifiedMissingIssues.length})
                  </CardTitle>
                </div>
              </CardHeader>
              <p className="mb-3 text-[13px] text-muted">
                Appeared in v{comparison.baseVersion.versionNumber} and absent in
                v{comparison.targetVersion.versionNumber}, but not marked resolved
                because the transaction, rule evaluation, or evidence was missing
                or inconclusive.
              </p>
              <div className="flex flex-col gap-3">
                {comparison.unverifiedMissingIssues.map((item) => (
                  <div
                    key={item.logicalKey}
                    className="rounded-control border border-severity-medium/60 bg-severity-medium-bg/30 p-3.5 text-[13px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={item.issue.severity} />
                        <span className="font-semibold text-text">
                          {item.issue.title}
                        </span>
                        <Badge className="bg-severity-medium-bg text-severity-medium">
                          {item.reason}
                        </Badge>
                      </div>
                      <Link
                        href={`/projects/${projectId}/issues/${item.issue.issueId}`}
                        className="font-mono text-[12px] text-brand-600 hover:underline"
                      >
                        Base {item.issue.issueCode}
                      </Link>
                    </div>
                    <p className="mt-1 text-text">{item.explanation}</p>
                    <p className="mt-1 font-mono text-[12px] text-muted">
                      TXN: {item.issue.transactionId} · Rule:{' '}
                      {item.issue.ruleKey}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {(diffTab === 'all' || diffTab === 'newlyDetected') &&
          comparison.newlyDetectedIssues.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ShieldAlert
                    size={18}
                    strokeWidth={1.75}
                    className="text-status-open"
                  />
                  <CardTitle>
                    Newly detected issues (
                    {comparison.newlyDetectedIssues.length})
                  </CardTitle>
                </div>
              </CardHeader>
              <div className="flex flex-col gap-3">
                {comparison.newlyDetectedIssues.map((item) => (
                  <div
                    key={item.logicalKey}
                    className="rounded-control border border-border bg-bg p-3.5 text-[13px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={item.issue.severity} />
                        <span className="font-semibold text-text">
                          {item.issue.title}
                        </span>
                        <Badge className="bg-status-open-bg text-status-open">
                          {item.classification}
                        </Badge>
                      </div>
                      <Link
                        href={`/projects/${projectId}/issues/${item.issue.issueId}`}
                        className="font-mono text-[12px] text-brand-600 hover:underline"
                      >
                        Target {item.issue.issueCode}
                      </Link>
                    </div>
                    <p className="mt-1 text-muted">{item.issue.description}</p>
                    <div className="mt-2 flex flex-wrap gap-3 font-mono text-[12px] text-muted">
                      <span>
                        TXN:{' '}
                        <Link
                          href={`/projects/${projectId}/transactions?transactionId=${encodeURIComponent(item.issue.transactionId)}&datasetId=${comparison.targetVersion.datasetId}`}
                          className="text-brand-600 hover:underline"
                        >
                          {item.issue.transactionId}
                        </Link>
                      </span>
                      <span>Actual: {item.issue.actualBehavior}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {(diffTab === 'all' || diffTab === 'changed') &&
          comparison.changedIssues.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <FileDiff
                    size={18}
                    strokeWidth={1.75}
                    className="text-brand-600"
                  />
                  <CardTitle>
                    Changed issues ({comparison.changedIssues.length})
                  </CardTitle>
                </div>
              </CardHeader>
              <div className="flex flex-col gap-3">
                {comparison.changedIssues.map((item) => (
                  <div
                    key={item.logicalKey}
                    className="rounded-control border border-border bg-bg p-3.5 text-[13px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={item.target.severity} />
                        <span className="font-semibold text-text">
                          {item.target.title}
                        </span>
                        <Badge className="bg-brand-50 text-brand-600">
                          {item.changes.length} attribute change(s)
                        </Badge>
                      </div>
                      <div className="flex gap-3 font-mono text-[12px]">
                        <Link
                          href={`/projects/${projectId}/issues/${item.base.issueId}`}
                          className="text-muted hover:underline"
                        >
                          v{comparison.baseVersion.versionNumber}{' '}
                          {item.base.issueCode}
                        </Link>
                        <Link
                          href={`/projects/${projectId}/issues/${item.target.issueId}`}
                          className="text-brand-600 hover:underline"
                        >
                          v{comparison.targetVersion.versionNumber}{' '}
                          {item.target.issueCode}
                        </Link>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-col gap-1.5">
                      {item.changes.map((chg) => (
                        <div
                          key={chg.field}
                          className="grid grid-cols-1 gap-2 rounded-control border border-border bg-surface px-3 py-2 text-[12px] md:grid-cols-3"
                        >
                          <span className="font-medium text-text">
                            {chg.label}
                          </span>
                          <span className="font-mono text-muted line-through">
                            {chg.before}
                          </span>
                          <span className="font-mono text-text">
                            {chg.after}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {(diffTab === 'all' || diffTab === 'persistent') &&
          comparison.persistentIssues.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Sparkles
                    size={18}
                    strokeWidth={1.75}
                    className="text-muted"
                  />
                  <CardTitle>
                    Persistent issues ({comparison.persistentIssues.length})
                  </CardTitle>
                </div>
              </CardHeader>
              <TableContainer>
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Rule / Issue</TableHeaderCell>
                      <TableHeaderCell>Transaction</TableHeaderCell>
                      <TableHeaderCell>Severity</TableHeaderCell>
                      <TableHeaderCell>Target Status</TableHeaderCell>
                      <TableHeaderCell className="text-right">
                        References
                      </TableHeaderCell>
                    </tr>
                  </TableHead>
                  <tbody>
                    {comparison.persistentIssues.map((item) => (
                      <TableRow key={item.logicalKey}>
                        <TableCell>
                          <div className="font-medium text-text">
                            {item.target.title}
                          </div>
                          <div className="font-mono text-[11px] text-muted">
                            {item.target.ruleKey}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-[13px]">
                          <Link
                            href={`/projects/${projectId}/transactions?transactionId=${encodeURIComponent(item.target.transactionId)}&datasetId=${comparison.targetVersion.datasetId}`}
                            className="text-brand-600 hover:underline"
                          >
                            {item.target.transactionId}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <SeverityBadge severity={item.target.severity} />
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={item.target.status} />
                        </TableCell>
                        <TableCell className="text-right font-mono text-[12px]">
                          <Link
                            href={`/projects/${projectId}/issues/${item.base.issueId}`}
                            className="mr-3 text-muted hover:underline"
                          >
                            {item.base.issueCode}
                          </Link>
                          <Link
                            href={`/projects/${projectId}/issues/${item.target.issueId}`}
                            className="text-brand-600 hover:underline"
                          >
                            {item.target.issueCode}
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              </TableContainer>
            </Card>
          ) : null}

          {comparison.summary.resolvedCount === 0 &&
          comparison.summary.unverifiedMissingCount === 0 &&
          comparison.summary.newlyDetectedCount === 0 &&
          comparison.summary.changedCount === 0 &&
          comparison.summary.persistentCount === 0 ? (
            <EmptyState
              icon={<CheckCircle2 size={22} strokeWidth={1.75} />}
              title="Zero issues in both versions"
              description="Both snapshots passed every evaluated integrity rule with 0 detected issues."
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
