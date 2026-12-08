'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Activity, Play } from 'lucide-react';
import {
  hasProjectPermission,
  ISSUE_CATEGORY_LABELS,
  type AnalysisRunSummary,
  type DatasetSummary,
  type ProjectSummary,
} from '@flowproof/shared';
import { AppShell } from '@/components/projects/AppShell';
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
  useToast,
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import {
  analysisApi,
  ApiClientError,
  datasetsApi,
  projectsApi,
} from '@/services/api-client';

function AnalysisPageInner() {
  const { projectId } = useParams<{ projectId: string }>();
  const searchParams = useSearchParams();
  const initialRunId = searchParams.get('runId');
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [runs, setRuns] = useState<AnalysisRunSummary[]>([]);
  const [selectedRun, setSelectedRun] = useState<AnalysisRunSummary | null>(
    null,
  );
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);

  const loadRunDetail = useCallback(
    async (runId: string) => {
      try {
        const res = await analysisApi.getRun(projectId, runId);
        setSelectedRun(res.run);
      } catch {
        addToast('error', 'Failed to load run details.');
      }
    },
    [projectId, addToast],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, listRes, dsRes, runsRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        datasetsApi.list(projectId),
        analysisApi.listRuns(projectId),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      const normalised = dsRes.datasets.filter(
        (d) => d.status === 'NORMALISED',
      );
      setDatasets(normalised);
      if (normalised[0]) {
        setSelectedDatasetId(normalised[0].id);
      }
      setRuns(runsRes.runs);
      const targetRunId = initialRunId ?? runsRes.runs[0]?.id;
      if (targetRunId) {
        await loadRunDetail(targetRunId);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      addToast('error', 'Failed to load analysis history.');
    } finally {
      setLoading(false);
    }
  }, [projectId, initialRunId, router, addToast, loadRunDetail]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadAll();
  }, [authLoading, user, router, loadAll]);

  const handleRun = async () => {
    if (!project || !selectedDatasetId) return;
    setRunning(true);
    try {
      const res = await analysisApi.run(project.id, {
        datasetId: selectedDatasetId,
      });
      setRuns((prev) => [res.run, ...prev]);
      setSelectedRun(res.run);
      addToast(
        'success',
        `Analysis completed: ${res.run.issuesFound} issue(s) detected.`,
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Analysis failed.',
      );
    } finally {
      setRunning(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading analysis runs...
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

  const canRunAnalysis = hasProjectPermission(project.role, 'ANALYSIS_RUN');

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold leading-8">
            Integrity analysis
          </h1>
          <p className="mt-1 text-[14px] text-muted">
            Execute deterministic integrity checks against normalised datasets
            and inspect run results.
          </p>
        </div>

        {canRunAnalysis && datasets.length > 0 ? (
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-64">
              <Select
                label="Normalised dataset"
                value={selectedDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                options={datasets.map((d) => ({
                  value: d.id,
                  label: `${d.name} (${d.recordCount} records)`,
                }))}
              />
            </div>
            <Button
              onClick={() => void handleRun()}
              disabled={!selectedDatasetId || running}
            >
              <Play size={15} strokeWidth={1.75} />
              <span>{running ? 'Running...' : 'Run analysis'}</span>
            </Button>
          </div>
        ) : null}
      </div>

      {runs.length === 0 ? (
        <EmptyState
          icon={<Activity size={22} strokeWidth={1.75} />}
          title="No integrity analysis runs yet"
          description="Upload and normalise a dataset first, then run your configured rules."
          action={
            <Link href={`/projects/${project.id}/upload`}>
              <Button size="sm">Go to Upload</Button>
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Run ID</TableHeaderCell>
                  <TableHeaderCell>Dataset</TableHeaderCell>
                  <TableHeaderCell>Transactions</TableHeaderCell>
                  <TableHeaderCell>Checks</TableHeaderCell>
                  <TableHeaderCell>Issues</TableHeaderCell>
                  <TableHeaderCell>Executed</TableHeaderCell>
                  <TableHeaderCell className="text-right">View</TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {runs.map((run) => (
                  <TableRow
                    key={run.id}
                    className={
                      selectedRun?.id === run.id ? 'bg-brand-50/50' : undefined
                    }
                  >
                    <TableCell className="font-mono text-[12px]">
                      {run.id.slice(0, 8)}
                    </TableCell>
                    <TableCell>{run.datasetName ?? 'Dataset'}</TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {run.totalTransactions}
                    </TableCell>
                    <TableCell className="font-mono text-[13px] tabular-nums">
                      {run.checksPassed}/{run.checksPerformed} passed
                      {run.inconclusiveChecks > 0
                        ? ` (${run.inconclusiveChecks} inconclusive)`
                        : ''}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">
                      <span
                        className={
                          run.issuesFound > 0
                            ? 'font-semibold text-status-open'
                            : 'text-state-pass'
                        }
                      >
                        {run.issuesFound}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                      {new Date(run.createdAt).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void loadRunDetail(run.id)}
                      >
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableContainer>

          {selectedRun ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>
                    Run {selectedRun.id.slice(0, 8)} — Detected issues (
                    {selectedRun.issues?.length ?? selectedRun.issuesFound})
                  </CardTitle>
                  <p className="mt-0.5 text-[13px] text-muted">
                    {selectedRun.totalTransactions} transactions checked •{' '}
                    {selectedRun.checksPassed} passed •{' '}
                    {selectedRun.checksFailed} failed •{' '}
                    {selectedRun.inconclusiveChecks} inconclusive
                  </p>
                </div>
                {selectedRun.verification ? (
                  <div className="flex gap-2">
                    <Badge className="bg-status-resolved-bg text-status-resolved">
                      {selectedRun.verification.autoResolvedCount} resolved
                    </Badge>
                    {selectedRun.verification.reopenedCount > 0 ? (
                      <Badge className="bg-status-reopened-bg text-status-reopened">
                        {selectedRun.verification.reopenedCount} reopened
                      </Badge>
                    ) : null}
                  </div>
                ) : null}
              </CardHeader>

              {!selectedRun.issues || selectedRun.issues.length === 0 ? (
                <p className="text-[13px] text-state-pass">
                  No integrity violations detected in this run.
                </p>
              ) : (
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
                        <TableHeaderCell>Finding</TableHeaderCell>
                      </tr>
                    </TableHead>
                    <tbody>
                      {selectedRun.issues.map((issue) => (
                        <TableRow key={issue.id}>
                          <TableCell className="font-mono text-[12px] font-semibold">
                            {issue.issueCode}
                          </TableCell>
                          <TableCell className="font-mono text-[13px]">
                            {issue.transactionId}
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
                          <TableCell className="max-w-md text-[13px] text-muted">
                            <span className="font-medium text-text">
                              {issue.title}:
                            </span>{' '}
                            {issue.actualBehavior}
                          </TableCell>
                        </TableRow>
                      ))}
                    </tbody>
                  </Table>
                </TableContainer>
              )}
            </Card>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}

export default function ProjectAnalysisPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
          Loading analysis...
        </div>
      }
    >
      <AnalysisPageInner />
    </Suspense>
  );
}
