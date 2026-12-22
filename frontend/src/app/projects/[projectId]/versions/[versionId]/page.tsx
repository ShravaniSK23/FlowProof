'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  GitBranch,
  Play,
} from 'lucide-react';
import {
  hasProjectPermission,
  ISSUE_CATEGORY_LABELS,
  type ProjectSummary,
  type ProjectVersionDetail,
} from '@flowproof/shared';
import { AppShell } from '@/components/projects/AppShell';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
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
import { FieldMapperStep } from '@/components/upload/FieldMapperStep';
import { formatBytes } from '@/components/upload/UploadDropzone';
import { useAuth } from '@/hooks/use-auth';
import {
  ApiClientError,
  projectsApi,
  versionsApi,
} from '@/services/api-client';

export default function ProjectVersionDetailPage() {
  const { projectId, versionId } = useParams<{
    projectId: string;
    versionId: string;
  }>();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [version, setVersion] = useState<ProjectVersionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [analysing, setAnalysing] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, listRes, verRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        versionsApi.get(projectId, versionId),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      setVersion(verRes.version);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      addToast('error', 'Failed to load version details.');
    } finally {
      setLoading(false);
    }
  }, [projectId, versionId, router, addToast]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadDetail();
  }, [authLoading, user, router, loadDetail]);

  const handleRunAnalysis = async () => {
    if (!project || !version) return;
    setAnalysing(true);
    try {
      const res = await versionsApi.analyze(project.id, version.id);
      setVersion(res.version);
      addToast(
        'success',
        `Independent analysis completed for v${res.version.versionNumber}: ${res.run.issuesFound} issue(s) found.`,
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to analyse version snapshot.',
      );
    } finally {
      setAnalysing(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading version details...
      </div>
    );
  }

  if (!project || !version) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg p-6">
        <Card className="max-w-md p-6">
          <h1 className="text-[18px] font-semibold text-status-open">
            Version not found
          </h1>
          <div className="mt-4">
            <Link href={`/projects/${projectId}/upload?versionTab=history#dataset-library`}>
              <Button variant="secondary">Back to Dataset Library</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const canUpload = hasProjectPermission(project.role, 'DATASET_UPLOAD');
  const canAnalyze = hasProjectPermission(project.role, 'ANALYSIS_RUN');

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href={`/projects/${project.id}/upload?versionTab=history#dataset-library`}
            className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-text"
          >
            <ArrowLeft size={14} strokeWidth={1.75} />
            <span>Back to Dataset Library</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <GitBranch size={20} strokeWidth={1.75} className="text-brand-600" />
            <h1 className="font-mono text-[24px] font-semibold leading-8">
              v{version.versionNumber}
            </h1>
            {version.releaseTag ? (
              <Badge className="border border-border bg-bg text-muted">
                {version.releaseTag}
              </Badge>
            ) : null}
            <Badge className="bg-brand-50 text-brand-600">
              {version.status}
            </Badge>
          </div>
          {version.releaseTitle ? (
            <p className="mt-1 text-[15px] font-medium text-text">
              {version.releaseTitle}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {version.parentVersionId && version.analysisRunId ? (
            <Link
              href={`/projects/${project.id}/upload?versionTab=compare&baseVersionId=${version.parentVersionId}&targetVersionId=${version.id}#dataset-library`}
            >
              <Button variant="secondary" size="sm">
                <ArrowLeftRight size={14} strokeWidth={1.75} />
                <span>
                  Compare vs v{version.parentVersionNumber ?? 'parent'}
                </span>
              </Button>
            </Link>
          ) : null}
          {canUpload && !mappingOpen ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMappingOpen(true)}
            >
              {version.dataset.status === 'NORMALISED'
                ? 'Remap fields'
                : 'Map fields & normalise'}
            </Button>
          ) : null}
          {canAnalyze && version.dataset.status === 'NORMALISED' ? (
            <Button
              size="sm"
              disabled={analysing}
              onClick={() => void handleRunAnalysis()}
            >
              <Play size={14} strokeWidth={1.75} />
              <span>
                {analysing
                  ? 'Analysing...'
                  : version.analysisRunId
                    ? 'Re-run version analysis'
                    : 'Run integrity analysis'}
              </span>
            </Button>
          ) : null}
        </div>
      </div>

      {mappingOpen ? (
        <div className="mb-6">
          <FieldMapperStep
            projectId={project.id}
            datasetId={version.datasetId}
            datasetName={`v${version.versionNumber} — ${version.releaseTitle || version.dataset.name}`}
            defaultCurrency={
              version.configSnapshot?.currency ?? project.currency
            }
            onBack={() => setMappingOpen(false)}
            onNormalised={() => {
              setMappingOpen(false);
              void loadDetail();
            }}
          />
        </div>
      ) : null}

      <div className="flex flex-col gap-6">
        {/* Release metadata & config snapshot */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Release details</CardTitle>
            </CardHeader>
            <dl className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="text-muted">Created by</dt>
                <dd className="mt-0.5 font-medium text-text">
                  {version.createdByName ?? 'Unknown'}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Created at</dt>
                <dd className="mt-0.5 font-mono text-text">
                  {new Date(version.createdAt).toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Parent version</dt>
                <dd className="mt-0.5 font-mono text-text">
                  {version.parentVersionId ? (
                    <Link
                      href={`/projects/${project.id}/versions/${version.parentVersionId}`}
                      className="text-brand-600 hover:underline"
                    >
                      v{version.parentVersionNumber}
                    </Link>
                  ) : (
                    'None (initial baseline)'
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Snapshot archive</dt>
                <dd className="mt-0.5 font-mono text-text">
                  {version.dataset.originalFilename}
                </dd>
              </div>
            </dl>
            {version.releaseNotes ? (
              <div className="mt-4 rounded-control border border-border bg-bg p-3 text-[13px] text-text">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Release notes
                </p>
                <p className="whitespace-pre-wrap">{version.releaseNotes}</p>
              </div>
            ) : null}
            {version.releaseDetails &&
            Object.keys(version.releaseDetails).length > 0 ? (
              <div className="mt-3 rounded-control border border-border bg-bg p-3 font-mono text-[12px] text-muted">
                {Object.entries(version.releaseDetails).map(([k, v]) => (
                  <div key={k}>
                    <span className="text-text">{k}:</span> {String(v)}
                  </div>
                ))}
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Snapshot metrics &amp; config</CardTitle>
            </CardHeader>
            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="rounded-control border border-border bg-bg p-3">
                <p className="text-muted">Transactions analysed</p>
                <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">
                  {version.latestRun?.totalTransactions ?? 0}
                </p>
              </div>
              <div className="rounded-control border border-border bg-bg p-3">
                <p className="text-muted">Issues found</p>
                <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">
                  {version.latestRun?.issuesFound ?? 0}
                </p>
              </div>
              <div className="rounded-control border border-border bg-bg p-3">
                <p className="text-muted">Checks passed</p>
                <p className="mt-0.5 font-mono text-[18px] font-semibold text-status-resolved tabular-nums">
                  {version.latestRun?.checksPassed ?? 0} /{' '}
                  {version.latestRun?.checksPerformed ?? 0}
                </p>
              </div>
              <div className="rounded-control border border-border bg-bg p-3">
                <p className="text-muted">Normalised records</p>
                <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">
                  {version.dataset.recordCount}
                </p>
              </div>
            </div>
            {version.configSnapshot ? (
              <div className="mt-4 text-[12px] text-muted">
                <span className="font-medium text-text">Workflow:</span>{' '}
                <span className="font-mono">
                  {version.configSnapshot.workflow.join(' → ')}
                </span>{' '}
                · Currency:{' '}
                <span className="font-mono">
                  {version.configSnapshot.currency}
                </span>
              </div>
            ) : null}
          </Card>
        </div>

        {/* Source Files in Dataset Snapshot */}
        {version.dataset.sourceFiles &&
        version.dataset.sourceFiles.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>
                ZIP dataset snapshot files ({version.dataset.sourceFiles.length}
                )
              </CardTitle>
            </CardHeader>
            <TableContainer>
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell>File</TableHeaderCell>
                    <TableHeaderCell>Kind</TableHeaderCell>
                    <TableHeaderCell>Service</TableHeaderCell>
                    <TableHeaderCell>Records</TableHeaderCell>
                    <TableHeaderCell>Size</TableHeaderCell>
                  </tr>
                </TableHead>
                <tbody>
                  {version.dataset.sourceFiles.map((sf) => (
                    <TableRow key={sf.id}>
                      <TableCell className="font-mono text-[13px]">
                        {sf.filename}
                      </TableCell>
                      <TableCell>
                        <Badge className="border border-border bg-bg text-muted">
                          {sf.fileKind}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-[13px] text-muted">
                        {sf.serviceName ?? '—'}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">
                        {sf.recordCount}
                      </TableCell>
                      <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                        {formatBytes(sf.sizeBytes)}
                      </TableCell>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            </TableContainer>
          </Card>
        ) : null}

        {/* Detected Issues in this Version */}
        <Card>
          <CardHeader>
            <CardTitle>
              Detected issues in v{version.versionNumber} (
              {version.issues.length})
            </CardTitle>
          </CardHeader>
          {!version.analysisRunId ? (
            <EmptyState
              icon={<Activity size={20} strokeWidth={1.75} />}
              title="Version not analysed yet"
              description="Map fields (if needed) and run independent integrity analysis to detect issues for this snapshot."
            />
          ) : version.issues.length === 0 ? (
            <p className="text-[13px] text-muted">
              No integrity issues were detected in version v
              {version.versionNumber}.
            </p>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell>Issue</TableHeaderCell>
                    <TableHeaderCell>Transaction</TableHeaderCell>
                    <TableHeaderCell>Category</TableHeaderCell>
                    <TableHeaderCell>Severity</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell className="text-right">
                      Inspect
                    </TableHeaderCell>
                  </tr>
                </TableHead>
                <tbody>
                  {version.issues.map((issue) => (
                    <TableRow key={issue.id}>
                      <TableCell>
                        <div className="font-medium text-text">
                          {issue.title}
                        </div>
                        <div className="font-mono text-[11px] text-muted">
                          {issue.issueCode} · {issue.ruleKey}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-[13px]">
                        <Link
                          href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(issue.transactionId)}&datasetId=${version.datasetId}`}
                          className="text-brand-600 hover:underline"
                        >
                          {issue.transactionId}
                        </Link>
                      </TableCell>
                      <TableCell className="text-[12px] text-muted">
                        {ISSUE_CATEGORY_LABELS[issue.category]}
                      </TableCell>
                      <TableCell>
                        <SeverityBadge severity={issue.severity} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={issue.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/projects/${project.id}/issues/${issue.id}`}
                        >
                          <Button variant="secondary" size="sm">
                            Open
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            </TableContainer>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
