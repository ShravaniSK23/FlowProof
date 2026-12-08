'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Activity, Play, Upload } from 'lucide-react';
import {
  ENVIRONMENT_LABELS,
  hasProjectPermission,
  ROLE_LABELS,
  type DatasetSummary,
  type ProjectOverviewStats,
  type ProjectSummary,
} from '@flowproof/shared';
import { OverviewCharts } from '@/components/dashboard/OverviewCharts';
import { AppShell } from '@/components/projects/AppShell';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Select,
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

export default function ProjectOverviewPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [overview, setOverview] = useState<ProjectOverviewStats | null>(null);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [runModalOpen, setRunModalOpen] = useState(false);
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [running, setRunning] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projRes, listRes, overviewRes, dsRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        analysisApi.overview(projectId),
        datasetsApi.list(projectId),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      setOverview(overviewRes);
      const normalised = dsRes.datasets.filter(
        (d) => d.status === 'NORMALISED',
      );
      setDatasets(normalised);
      if (normalised[0]) {
        setSelectedDatasetId(normalised[0].id);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load project.',
      );
    } finally {
      setLoading(false);
    }
  }, [projectId, router]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadOverview();
  }, [authLoading, user, router, loadOverview]);

  const handleRunAnalysis = async () => {
    if (!project || !selectedDatasetId) return;
    setRunning(true);
    try {
      const res = await analysisApi.run(project.id, {
        datasetId: selectedDatasetId,
      });
      addToast(
        'success',
        `Analysis completed: ${res.run.issuesFound} issue(s) found.`,
      );
      setRunModalOpen(false);
      await loadOverview();
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to run integrity analysis.',
      );
    } finally {
      setRunning(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading project overview...
      </div>
    );
  }

  if (error || !project || !overview) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg p-6">
        <Card className="max-w-md p-6">
          <h1 className="text-[18px] font-semibold text-status-open">
            Access unavailable
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            {error ?? 'Project not found.'}
          </p>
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
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[24px] font-semibold leading-8">
              {project.name}
            </h1>
            <Badge className="border border-border bg-surface text-muted">
              {ENVIRONMENT_LABELS[project.environment]}
            </Badge>
            <Badge className="bg-brand-50 text-brand-600">
              {ROLE_LABELS[project.role]}
            </Badge>
          </div>
          {project.description ? (
            <p className="mt-1 text-[14px] text-muted">{project.description}</p>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {canRunAnalysis ? (
            <Button
              onClick={() => {
                if (datasets.length === 0) {
                  router.push(`/projects/${project.id}/upload`);
                } else {
                  setRunModalOpen(true);
                }
              }}
            >
              <Play size={15} strokeWidth={1.75} />
              <span>Run analysis</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Stat cards */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Card>
          <p className="text-[12px] font-medium text-muted">
            Transactions analysed
          </p>
          <p className="mt-1 font-mono text-[24px] font-semibold tabular-nums text-text">
            {overview.transactionsAnalysed}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] font-medium text-muted">Checks performed</p>
          <p className="mt-1 font-mono text-[24px] font-semibold tabular-nums text-text">
            {overview.checksPerformed}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] font-medium text-muted">Checks passed</p>
          <p className="mt-1 font-mono text-[24px] font-semibold tabular-nums text-state-pass">
            {overview.checksPassed}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] font-medium text-muted">Checks failed</p>
          <p className="mt-1 font-mono text-[24px] font-semibold tabular-nums text-state-fail">
            {overview.checksFailed}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] font-medium text-muted">Open issues</p>
          <p className="mt-1 font-mono text-[24px] font-semibold tabular-nums text-status-open">
            {overview.openIssues}
          </p>
        </Card>
      </div>

      <div className="mb-6">
        <OverviewCharts
          issuesBySeverity={overview.issuesBySeverity}
          issuesByCategory={overview.issuesByCategory}
        />
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-text">Recent runs</h2>
          <Link
            href={`/projects/${project.id}/analysis`}
            className="text-[13px] font-medium text-brand-600 hover:underline"
          >
            View all runs
          </Link>
        </div>

        {overview.recentRuns.length === 0 ? (
          <EmptyState
            icon={<Activity size={20} strokeWidth={1.75} />}
            title="No analysis runs yet"
            description="Upload and normalise a transaction dataset, then run integrity checks."
            action={
              canRunAnalysis ? (
                <Link href={`/projects/${project.id}/upload`}>
                  <Button size="sm">
                    <Upload size={14} strokeWidth={1.75} />
                    <span>Upload dataset</span>
                  </Button>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Run ID</TableHeaderCell>
                  <TableHeaderCell>Mode</TableHeaderCell>
                  <TableHeaderCell>Dataset</TableHeaderCell>
                  <TableHeaderCell>Transactions</TableHeaderCell>
                  <TableHeaderCell>Checks</TableHeaderCell>
                  <TableHeaderCell>Issues</TableHeaderCell>
                  <TableHeaderCell>Time</TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {overview.recentRuns.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="font-mono text-[12px]">
                      <Link
                        href={`/projects/${project.id}/analysis?runId=${run.id}`}
                        className="text-brand-600 hover:underline"
                      >
                        {run.id.slice(0, 8)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge className="border border-border bg-bg text-muted">
                        Analysis
                      </Badge>
                    </TableCell>
                    <TableCell>{run.datasetName ?? 'Dataset'}</TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {run.totalTransactions}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums text-[13px]">
                      {run.checksPassed}/{run.checksPerformed} passed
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
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableContainer>
        )}
      </div>

      <Dialog
        open={runModalOpen}
        onClose={() => setRunModalOpen(false)}
        title="Run integrity analysis"
        description="Select a normalised dataset to evaluate against enabled integrity rules."
      >
        <div className="flex flex-col gap-4">
          <Select
            label="Normalised dataset"
            value={selectedDatasetId}
            onChange={(e) => setSelectedDatasetId(e.target.value)}
            options={datasets.map((d) => ({
              value: d.id,
              label: `${d.name} (${d.recordCount} records)`,
            }))}
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setRunModalOpen(false)}
              disabled={running}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleRunAnalysis()}
              disabled={!selectedDatasetId || running}
            >
              {running ? 'Running checks...' : 'Run analysis'}
            </Button>
          </div>
        </div>
      </Dialog>
    </AppShell>
  );
}
