'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileBarChart2, FileSpreadsheet } from 'lucide-react';
import {
  type ProjectSummary,
  type ReportFormat,
  type ReportPreviewResponse,
  type ReportRunSummary,
} from '@flowproof/shared';
import { AppShell } from '@/components/projects/AppShell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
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
  ApiClientError,
  projectsApi,
  reportsApi,
} from '@/services/api-client';

export default function ProjectReportsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [runs, setRuns] = useState<ReportRunSummary[]>([]);
  const [preview, setPreview] = useState<ReportPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const loadPreviewFor = useCallback(
    async (run: ReportRunSummary) => {
      setLoadingPreview(true);
      try {
        const res = await reportsApi.preview(projectId, run.id, run.runType);
        setPreview(res);
      } catch (err) {
        addToast(
          'error',
          err instanceof ApiClientError
            ? err.message
            : 'Failed to load report preview.',
        );
      } finally {
        setLoadingPreview(false);
      }
    },
    [projectId, addToast],
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [projRes, listRes, runsRes] = await Promise.all([
          projectsApi.get(projectId),
          projectsApi.list(),
          reportsApi.list(projectId),
        ]);
        if (cancelled) return;
        setProject(projRes.project);
        setProjects(listRes.projects);
        setRuns(runsRes.runs);
        if (runsRes.runs[0]) {
          await loadPreviewFor(runsRes.runs[0]);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 401) {
          router.replace('/login');
          return;
        }
        addToast('error', 'Failed to load reports.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, projectId, router, addToast, loadPreviewFor]);

  const handleDownload = async (
    run: ReportRunSummary,
    format: ReportFormat,
  ) => {
    const key = `${run.id}-${format}`;
    setDownloadingKey(key);
    try {
      await reportsApi.download(projectId, run.id, run.runType, format);
      addToast('success', `${format} report downloaded.`);
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : `Failed to download ${format} report.`,
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading reports...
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

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-6">
        <h1 className="text-[24px] font-semibold leading-8">Reports</h1>
        <p className="mt-1 text-[14px] text-muted">
          View and download locally generated PDF and CSV reports for integrity
          analysis and failure simulation runs.
        </p>
      </div>

      {runs.length === 0 ? (
        <EmptyState
          icon={<FileBarChart2 size={22} strokeWidth={1.75} />}
          title="No reports generated yet"
          description="Run integrity analysis or a failure simulation first to generate downloadable PDF and CSV reports."
          action={
            <Link href={`/projects/${project.id}/analysis`}>
              <Button size="sm">Go to Analysis</Button>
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
                  <TableHeaderCell>Type</TableHeaderCell>
                  <TableHeaderCell>Dataset / Scenario</TableHeaderCell>
                  <TableHeaderCell>Date</TableHeaderCell>
                  <TableHeaderCell>Checks</TableHeaderCell>
                  <TableHeaderCell>Issues</TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Actions
                  </TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {runs.map((run) => (
                  <TableRow key={`${run.runType}-${run.id}`}>
                    <TableCell className="font-mono text-[12px] text-text">
                      {run.id.slice(0, 8)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={
                          run.runType === 'ANALYSIS'
                            ? 'bg-brand-50 text-brand-600'
                            : 'border border-border bg-bg text-muted'
                        }
                      >
                        {run.runType === 'ANALYSIS' ? 'Analysis' : 'Simulation'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-[13px] text-text">
                      {run.title}
                    </TableCell>
                    <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                      {new Date(run.createdAt).toLocaleString()}
                    </TableCell>
                    <TableCell className="font-mono text-[12px] tabular-nums text-muted">
                      {run.checksPassed}/{run.checksPerformed} passed
                    </TableCell>
                    <TableCell className="font-mono text-[13px] font-semibold tabular-nums">
                      {run.issuesFound}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void loadPreviewFor(run)}
                        >
                          <Eye size={13} strokeWidth={1.75} />
                          <span>View</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={downloadingKey === `${run.id}-PDF`}
                          onClick={() => void handleDownload(run, 'PDF')}
                        >
                          <Download size={13} strokeWidth={1.75} />
                          <span>PDF</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={downloadingKey === `${run.id}-CSV`}
                          onClick={() => void handleDownload(run, 'CSV')}
                        >
                          <FileSpreadsheet size={13} strokeWidth={1.75} />
                          <span>CSV</span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableContainer>

          {loadingPreview ? (
            <Card>
              <p className="text-[13px] text-muted">
                Preparing report preview...
              </p>
            </Card>
          ) : preview ? (
            <div className="rounded-card border border-border bg-white p-6 text-slate-900 shadow-card">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Print / PDF Report Preview
                  </p>
                  <h2 className="mt-0.5 text-[19px] font-semibold text-slate-900">
                    {preview.project.name} — {preview.run.title}
                  </h2>
                  <p className="mt-1 font-mono text-[12px] text-slate-600">
                    Run ID: {preview.run.id} ·{' '}
                    {new Date(preview.run.createdAt).toLocaleString()} · Dataset:{' '}
                    {preview.run.datasetName}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void handleDownload(
                        { ...preview.run },
                        'PDF',
                      )
                    }
                  >
                    <Download size={13} strokeWidth={1.75} />
                    <span>Download PDF</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void handleDownload(
                        { ...preview.run },
                        'CSV',
                      )
                    }
                  >
                    <FileSpreadsheet size={13} strokeWidth={1.75} />
                    <span>Download CSV</span>
                  </Button>
                </div>
              </div>

              <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ['Transactions', preview.run.totalTransactions],
                  ['Checks run', preview.run.checksPerformed],
                  ['Passed', preview.run.checksPassed],
                  ['Failed', preview.run.checksFailed],
                  ['Issues', preview.run.issuesFound],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="rounded-control border border-slate-200 bg-slate-50 p-3"
                  >
                    <p className="text-[11px] font-medium text-slate-500">
                      {label}
                    </p>
                    <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums text-slate-900">
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              <h3 className="mb-3 text-[14px] font-semibold text-slate-900">
                Issues & Evidence ({preview.issues.length})
              </h3>
              {preview.issues.length === 0 ? (
                <p className="mb-6 text-[13px] text-slate-600">
                  No integrity violations recorded in this run.
                </p>
              ) : (
                <div className="mb-6 flex flex-col gap-3">
                  {preview.issues.map((issue) => (
                    <div
                      key={`${issue.issueCode}-${issue.transactionId}`}
                      className="rounded-control border border-slate-200 p-3.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] font-semibold text-slate-800">
                          {issue.issueCode}
                        </span>
                        {issue.severity ? (
                          <SeverityBadge severity={issue.severity} />
                        ) : null}
                        {issue.status ? (
                          <StatusBadge status={issue.status} />
                        ) : null}
                        <span className="font-mono text-[12px] text-slate-600">
                          TXN: {issue.transactionId}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] font-semibold text-slate-900">
                        {issue.title}
                      </p>
                      <p className="mt-0.5 text-[12px] text-slate-600">
                        {issue.description}
                      </p>
                      <div className="mt-2 grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-2">
                        <p className="rounded bg-slate-50 px-2.5 py-1.5 text-slate-700">
                          <strong>Expected:</strong> {issue.expectedBehavior}
                        </p>
                        <p className="rounded bg-slate-50 px-2.5 py-1.5 text-slate-700">
                          <strong>Actual:</strong> {issue.actualBehavior}
                        </p>
                      </div>
                      {issue.notesSummary.length > 0 ? (
                        <p className="mt-2 text-[12px] text-slate-600">
                          <strong>Investigation notes:</strong>{' '}
                          {issue.notesSummary.join(' | ')}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}

              <h3 className="mb-2 text-[14px] font-semibold text-slate-900">
                Investigation & Audit History (
                {preview.investigationHistory.length})
              </h3>
              {preview.investigationHistory.length === 0 ? (
                <p className="text-[12px] text-slate-600">
                  No audit events linked to this run.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-control border border-slate-200 text-[12px]">
                  {preview.investigationHistory.slice(0, 15).map((ev) => (
                    <li
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="font-mono text-slate-800">
                        {ev.action} · {ev.actorName ?? 'System'}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
