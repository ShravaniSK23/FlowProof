'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  ISSUE_CATEGORIES,
  ISSUE_CATEGORY_LABELS,
  ISSUE_STATUSES,
  ISSUE_STATUS_META,
  SEVERITY_LEVELS,
  SEVERITY_META,
  type AnalysisRunSummary,
  type DetectedIssueSummary,
  type IssueCategory,
  type IssueStatus,
  type ProjectSummary,
  type SeverityLevel,
} from '@flowproof/shared';
import { AppShell } from '@/components/projects/AppShell';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  SeverityBadge,
  StatusBadge,
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import {
  analysisApi,
  ApiClientError,
  issuesApi,
  projectsApi,
} from '@/services/api-client';

export default function ProjectIssuesPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [runs, setRuns] = useState<AnalysisRunSummary[]>([]);
  const [issues, setIssues] = useState<DetectedIssueSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 20;

  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [runFilter, setRunFilter] = useState('');
  const [txnFilter, setTxnFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, listRes, runsRes, issuesRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        analysisApi.listRuns(projectId),
        issuesApi.list(projectId, {
          severity: (severityFilter || undefined) as SeverityLevel | undefined,
          status: (statusFilter || undefined) as IssueStatus | undefined,
          category: (categoryFilter || undefined) as IssueCategory | undefined,
          analysisRunId: runFilter || undefined,
          transactionId: txnFilter.trim() || undefined,
          page,
          limit,
        }),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      setRuns(runsRes.runs);
      setIssues(issuesRes.items);
      setTotal(issuesRes.total);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      addToast('error', 'Failed to load detected issues.');
    } finally {
      setLoading(false);
    }
  }, [
    projectId,
    severityFilter,
    statusFilter,
    categoryFilter,
    runFilter,
    txnFilter,
    page,
    router,
    addToast,
  ]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadIssues();
  }, [authLoading, user, router, loadIssues]);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading issues...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg p-6">
        <Card className="max-w-md p-6">
          <h1 className="text-[18px] font-semibold text-status-open">
            Project unavailable
          </h1>
          <div className="mt-4">
            <Link href="/dashboard">
              <Button variant="secondary">Back to projects</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-6">
        <h1 className="text-[24px] font-semibold leading-8">
          Detected issues
        </h1>
        <p className="mt-1 text-[14px] text-muted">
          Inspect integrity violations with supporting evidence, violated rules,
          and transaction timelines.
        </p>
      </div>

      <Card className="mb-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select
            label="Severity"
            value={severityFilter}
            onChange={(e) => {
              setPage(1);
              setSeverityFilter(e.target.value);
            }}
            options={[
              { value: '', label: 'All severities' },
              ...SEVERITY_LEVELS.map((s) => ({
                value: s,
                label: SEVERITY_META[s].label,
              })),
            ]}
          />
          <Select
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            options={[
              { value: '', label: 'All statuses' },
              ...ISSUE_STATUSES.map((st) => ({
                value: st,
                label: ISSUE_STATUS_META[st].label,
              })),
            ]}
          />
          <Select
            label="Category"
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
            options={[
              { value: '', label: 'All categories' },
              ...ISSUE_CATEGORIES.map((c) => ({
                value: c,
                label: ISSUE_CATEGORY_LABELS[c],
              })),
            ]}
          />
          <Select
            label="Analysis run"
            value={runFilter}
            onChange={(e) => {
              setPage(1);
              setRunFilter(e.target.value);
            }}
            options={[
              { value: '', label: 'All runs' },
              ...runs.map((r) => ({
                value: r.id,
                label: `${r.id.slice(0, 8)} (${r.datasetName ?? 'Run'})`,
              })),
            ]}
          />
          <Input
            label="Transaction ID"
            placeholder="Filter TXN..."
            value={txnFilter}
            onChange={(e) => {
              setPage(1);
              setTxnFilter(e.target.value);
            }}
          />
        </div>
      </Card>

      {issues.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle size={22} strokeWidth={1.75} />}
          title="No matching issues found"
          description="Run integrity analysis on a normalised dataset or broaden your filters."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Issue ID</TableHeaderCell>
                  <TableHeaderCell>Transaction ID</TableHeaderCell>
                  <TableHeaderCell>Services</TableHeaderCell>
                  <TableHeaderCell>Category</TableHeaderCell>
                  <TableHeaderCell>Severity</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Detected at</TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {issues.map((issue) => (
                  <TableRow key={issue.id}>
                    <TableCell className="font-mono text-[12px] font-semibold">
                      <Link
                        href={`/projects/${project.id}/issues/${issue.id}`}
                        className="text-brand-600 hover:underline"
                      >
                        {issue.issueCode}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-[13px]">
                      <Link
                        href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(issue.transactionId)}`}
                        className="text-text hover:text-brand-600 hover:underline"
                      >
                        {issue.transactionId}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-[12px] text-muted">
                      {issue.affectedServices.join(', ')}
                    </TableCell>
                    <TableCell className="text-[13px]">
                      {ISSUE_CATEGORY_LABELS[issue.category]}
                    </TableCell>
                    <TableCell>
                      <SeverityBadge severity={issue.severity} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={issue.status} />
                    </TableCell>
                    <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                      {new Date(issue.detectedAt).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableContainer>

          <div className="flex items-center justify-between text-[13px] text-muted">
            <span>
              Showing {issues.length} of {total} issues (page {page} of{' '}
              {totalPages})
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} strokeWidth={1.75} />
                <span>Previous</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <span>Next</span>
                <ChevronRight size={14} strokeWidth={1.75} />
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
