'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronRight,
  FileDiff,
  GitBranch,
  HelpCircle,
  OctagonAlert,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  hasProjectPermission,
  ISSUE_CATEGORY_LABELS,
  type AnalysisRunSummary,
  type ApiErrorDetail,
  type DatasetNormalisationResult,
  type ProjectSummary,
  type ProjectVersionStatus,
  type ProjectVersionSummary,
  type VersionComparisonResponse,
} from '@flowproof/shared';
import { AppShell } from '@/components/projects/AppShell';
import { RulesManager } from '@/components/rules/RulesManager';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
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
import { FieldMapperStep } from '@/components/upload/FieldMapperStep';
import {
  formatBytes,
  UploadDropzone,
} from '@/components/upload/UploadDropzone';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/cn';
import {
  ApiClientError,
  projectsApi,
  versionsApi,
} from '@/services/api-client';

type VersionsTab = 'history' | 'create' | 'compare';
type DiffTab =
  | 'all'
  | 'resolved'
  | 'unverified'
  | 'persistent'
  | 'newlyDetected'
  | 'changed';

function suggestNextMinorSemver(versions: ProjectVersionSummary[]): string {
  if (versions.length === 0) return '1.0.0';
  const latest = versions[0]?.versionNumber ?? '';
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(latest);
  if (!match) return '1.0.0';
  const major = Number.parseInt(match[1]!, 10);
  const minor = Number.parseInt(match[2]!, 10);
  return `${major}.${minor + 1}.0`;
}

function versionStatusBadgeClass(status: ProjectVersionStatus): string {
  switch (status) {
    case 'ANALYSED':
      return 'bg-status-resolved-bg text-status-resolved';
    case 'NORMALISED':
      return 'bg-brand-50 text-brand-600';
    case 'FAILED':
      return 'bg-status-open-bg text-status-open';
    default:
      return 'border border-border bg-bg text-muted';
  }
}

function VersionsPageInner() {
  const { projectId } = useParams<{ projectId: string }>();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') as VersionsTab | null;
  const initialBase = searchParams.get('baseVersionId') ?? '';
  const initialTarget = searchParams.get('targetVersionId') ?? '';

  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [versions, setVersions] = useState<ProjectVersionSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<VersionsTab>(
    initialTab === 'create' || initialTab === 'compare'
      ? initialTab
      : 'history',
  );

  // Create new version state
  const [versionNumber, setVersionNumber] = useState('1.0.0');
  const [releaseTitle, setReleaseTitle] = useState('');
  const [releaseTag, setReleaseTag] = useState('');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [commitSha, setCommitSha] = useState('');
  const [parentVersionId, setParentVersionId] = useState('');
  const [allowUnmappedFields, setAllowUnmappedFields] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [creating, setCreating] = useState(false);
  const [createErrorMsg, setCreateErrorMsg] = useState<string | null>(null);
  const [createErrorDetails, setCreateErrorDetails] = useState<
    ApiErrorDetail[]
  >([]);

  // Post-upload mapping & independent analysis pipeline state
  const [createdVersion, setCreatedVersion] =
    useState<ProjectVersionSummary | null>(null);
  const [mappingActive, setMappingActive] = useState(false);
  const [normalisationResult, setNormalisationResult] =
    useState<DatasetNormalisationResult | null>(null);
  const [rulesStepActive, setRulesStepActive] = useState(false);
  const [selectedRuleIds, setSelectedRuleIds] = useState<string[] | undefined>(
    undefined,
  );
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [completedRun, setCompletedRun] = useState<AnalysisRunSummary | null>(
    null,
  );

  // Version comparison state
  const [baseVersionId, setBaseVersionId] = useState(initialBase);
  const [targetVersionId, setTargetVersionId] = useState(initialTarget);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [comparison, setComparison] =
    useState<VersionComparisonResponse | null>(null);
  const [diffTab, setDiffTab] = useState<DiffTab>('all');

  const analysedVersions = useMemo(
    () => versions.filter((v) => v.analysisRunId !== null),
    [versions],
  );

  const loadVersions = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, listRes, verRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        versionsApi.list(projectId),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      setVersions(verRes.versions);

      if (verRes.versions.length > 0) {
        setVersionNumber((prev) =>
          prev === '1.0.0' ? suggestNextMinorSemver(verRes.versions) : prev,
        );
        setParentVersionId((prev) => prev || verRes.versions[0]!.id);
      }

      const analysed = verRes.versions.filter((v) => v.analysisRunId !== null);
      if (analysed.length >= 2) {
        setTargetVersionId((prev) => prev || analysed[0]!.id);
        setBaseVersionId((prev) => prev || analysed[1]!.id);
      } else if (verRes.versions.length >= 2) {
        setTargetVersionId((prev) => prev || verRes.versions[0]!.id);
        setBaseVersionId((prev) => prev || verRes.versions[1]!.id);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      addToast('error', 'Unable to load project versions.');
    } finally {
      setLoading(false);
    }
  }, [projectId, router, addToast]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadVersions();
  }, [authLoading, user, router, loadVersions]);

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
      activeTab === 'compare' &&
      baseVersionId &&
      targetVersionId &&
      baseVersionId !== targetVersionId &&
      analysedVersions.some((v) => v.id === baseVersionId) &&
      analysedVersions.some((v) => v.id === targetVersionId)
    ) {
      void runComparison(baseVersionId, targetVersionId);
    }
  }, [
    activeTab,
    baseVersionId,
    targetVersionId,
    analysedVersions,
    runComparison,
  ]);

  const handleCreateVersion = async () => {
    if (!project || selectedFiles.length === 0) return;

    const zipFile = selectedFiles[0]!;
    if (!zipFile.name.toLowerCase().endsWith('.zip')) {
      setCreateErrorMsg(
        'Project version snapshots require a complete .zip dataset archive.',
      );
      return;
    }

    setCreating(true);
    setCreateErrorMsg(null);
    setCreateErrorDetails([]);
    setCreatedVersion(null);
    setNormalisationResult(null);
    setCompletedRun(null);

    try {
      const releaseDetails =
        commitSha.trim().length > 0
          ? { commit: commitSha.trim() }
          : undefined;

      const res = await versionsApi.create(project.id, {
        file: zipFile,
        versionNumber: versionNumber.trim(),
        releaseTitle: releaseTitle.trim() || undefined,
        releaseTag: releaseTag.trim() || undefined,
        releaseNotes: releaseNotes.trim() || undefined,
        releaseDetails,
        parentVersionId: parentVersionId || undefined,
        allowUnmappedFields,
      });

      setCreatedVersion(res.version);
      setVersions((prev) => [res.version, ...prev]);
      setSelectedFiles([]);
      setReleaseTitle('');
      setReleaseNotes('');
      setReleaseTag('');
      setCommitSha('');
      setMappingActive(true);
      setRulesStepActive(false);
      setVersionNumber(suggestNextMinorSemver([res.version, ...versions]));
      setParentVersionId(res.version.id);

      addToast(
        'success',
        `Version v${res.version.versionNumber} uploaded and validated (${res.version.dataset.recordCount} records).`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setCreateErrorMsg(err.message);
        setCreateErrorDetails(err.details ?? []);
        addToast('error', 'Failed to create project version.');
      } else {
        setCreateErrorMsg('Version upload failed. Please check your connection.');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleAnalyzeCreatedVersion = async () => {
    if (!project || !createdVersion) return;
    setRunningAnalysis(true);
    try {
      const res = await versionsApi.analyze(project.id, createdVersion.id, {
        ruleIds: selectedRuleIds,
      });
      setCompletedRun(res.run);
      setCreatedVersion(res.version);
      setVersions((prev) =>
        prev.map((v) => (v.id === res.version.id ? res.version : v)),
      );
      addToast(
        'success',
        `Version v${res.version.versionNumber} analysed: ${res.run.issuesFound} issue(s) found.`,
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to analyse version snapshot.',
      );
    } finally {
      setRunningAnalysis(false);
    }
  };

  const handleSelectComparePair = (baseId: string, targetId: string) => {
    setBaseVersionId(baseId);
    setTargetVersionId(targetId);
    setActiveTab('compare');
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading project versions...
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

  const canUpload = hasProjectPermission(project.role, 'DATASET_UPLOAD');

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold leading-8">
            Project versions
          </h1>
          <p className="mt-1 text-[14px] text-muted">
            Manage semantic versioned dataset snapshots, run independent
            integrity analysis, and track regressions across releases.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActiveTab('compare')}
            disabled={analysedVersions.length < 2}
          >
            <ArrowLeftRight size={14} strokeWidth={1.75} />
            <span>Compare versions</span>
          </Button>
          {canUpload ? (
            <Button size="sm" onClick={() => setActiveTab('create')}>
              <Plus size={14} strokeWidth={1.75} />
              <span>New version</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Project versions sections"
        className="mb-6 flex flex-wrap gap-1 border-b border-border"
      >
        {[
          {
            id: 'history' as const,
            label: `Version history (${versions.length})`,
          },
          ...(canUpload
            ? [{ id: 'create' as const, label: 'Create version snapshot' }]
            : []),
          {
            id: 'compare' as const,
            label: 'Version comparison',
          },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'border-b-2 px-4 py-2.5 text-[14px] font-medium transition-colors duration-150',
                active
                  ? 'border-brand-600 text-brand-600'
                  : 'border-transparent text-muted hover:text-text',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: VERSION HISTORY */}
      {activeTab === 'history' ? (
        versions.length === 0 ? (
          <EmptyState
            icon={<GitBranch size={22} strokeWidth={1.75} />}
            title="No project versions created yet"
            description="Create a versioned snapshot by uploading a ZIP dataset with a semantic version number (e.g. 1.0.0) and release details."
            action={
              canUpload ? (
                <Button size="sm" onClick={() => setActiveTab('create')}>
                  Create first version
                </Button>
              ) : undefined
            }
          />
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Version</TableHeaderCell>
                  <TableHeaderCell>Release details</TableHeaderCell>
                  <TableHeaderCell>Snapshot</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Integrity run</TableHeaderCell>
                  <TableHeaderCell>Created</TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Actions
                  </TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {versions.map((ver, idx) => {
                  const prevAnalysed = versions
                    .slice(idx + 1)
                    .find((candidate) => candidate.analysisRunId !== null);
                  return (
                    <TableRow key={ver.id}>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/projects/${project.id}/versions/${ver.id}`}
                            className="font-mono text-[13px] font-semibold text-brand-600 hover:underline"
                          >
                            v{ver.versionNumber}
                          </Link>
                          {ver.releaseTag ? (
                            <Badge className="border border-border bg-bg text-[11px] text-muted">
                              {ver.releaseTag}
                            </Badge>
                          ) : null}
                        </div>
                        {ver.parentVersionNumber ? (
                          <p className="mt-0.5 font-mono text-[11px] text-muted">
                            from v{ver.parentVersionNumber}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <p className="truncate font-medium text-text">
                          {ver.releaseTitle || ver.dataset.name}
                        </p>
                        {ver.releaseNotes ? (
                          <p className="mt-0.5 line-clamp-2 text-[12px] text-muted">
                            {ver.releaseNotes}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono text-[12px] text-muted">
                        <div>
                          {ver.dataset.fileCount} files ·{' '}
                          {ver.dataset.recordCount} records
                        </div>
                        <div>{formatBytes(ver.dataset.totalSizeBytes)}</div>
                      </TableCell>
                      <TableCell>
                        <Badge className={versionStatusBadgeClass(ver.status)}>
                          {ver.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-[12px]">
                        {ver.latestRun ? (
                          <div>
                            <span
                              className={
                                ver.latestRun.issuesFound > 0
                                  ? 'font-semibold text-status-open'
                                  : 'font-semibold text-status-resolved'
                              }
                            >
                              {ver.latestRun.issuesFound} issue(s)
                            </span>
                            <p className="text-muted">
                              {ver.latestRun.checksPassed}/
                              {ver.latestRun.checksPerformed} passed
                            </p>
                          </div>
                        ) : (
                          <span className="text-muted">Pending analysis</span>
                        )}
                      </TableCell>
                      <TableCell className="text-[12px] text-muted">
                        <div>{ver.createdByName ?? 'Unknown'}</div>
                        <div className="font-mono tabular-nums">
                          {new Date(ver.createdAt).toLocaleString()}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Link
                            href={`/projects/${project.id}/versions/${ver.id}`}
                          >
                            <Button variant="secondary" size="sm">
                              Details
                            </Button>
                          </Link>
                          {ver.analysisRunId && prevAnalysed ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                handleSelectComparePair(prevAnalysed.id, ver.id)
                              }
                            >
                              Diff v{prevAnalysed.versionNumber}
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          </TableContainer>
        )
      ) : null}

      {/* TAB 2: CREATE NEW VERSION SNAPSHOT */}
      {activeTab === 'create' && canUpload ? (
        <div className="flex flex-col gap-6">
          {/* Step pipeline bar */}
          <nav
            aria-label="Version creation workflow steps"
            className="flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface px-4 py-3 text-[13px]"
          >
            {[
              {
                id: 1,
                label: 'Version & ZIP snapshot',
                active: !createdVersion,
              },
              {
                id: 2,
                label: 'Map fields & normalise',
                active: Boolean(createdVersion) && mappingActive,
              },
              {
                id: 3,
                label: 'Configure rules & analyse',
                active:
                  Boolean(createdVersion) && rulesStepActive && !completedRun,
              },
              {
                id: 4,
                label: 'Snapshot analysed',
                active: Boolean(completedRun),
              },
            ].map((step, idx, arr) => (
              <div key={step.id} className="flex items-center gap-2">
                <span
                  className={cn(
                    'inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-semibold',
                    step.active
                      ? 'bg-brand-600 text-white'
                      : 'border border-border bg-bg text-muted',
                  )}
                >
                  {step.id}
                </span>
                <span
                  className={cn(
                    step.active ? 'font-semibold text-text' : 'text-muted',
                  )}
                >
                  {step.label}
                </span>
                {idx < arr.length - 1 ? (
                  <ChevronRight
                    size={14}
                    strokeWidth={1.75}
                    className="text-faint"
                    aria-hidden="true"
                  />
                ) : null}
              </div>
            ))}
          </nav>

          {mappingActive && createdVersion ? (
            <FieldMapperStep
              projectId={project.id}
              datasetId={createdVersion.datasetId}
              datasetName={`v${createdVersion.versionNumber} — ${createdVersion.releaseTitle || createdVersion.dataset.name}`}
              defaultCurrency={project.currency}
              onBack={() => {
                setMappingActive(false);
                setCreatedVersion(null);
              }}
              onNormalised={(result) => {
                setNormalisationResult(result);
                setMappingActive(false);
                setRulesStepActive(true);
                setVersions((prev) =>
                  prev.map((v) =>
                    v.id === createdVersion.id
                      ? { ...v, status: 'NORMALISED', dataset: result.dataset }
                      : v,
                  ),
                );
              }}
            />
          ) : rulesStepActive && createdVersion ? (
            <div className="flex flex-col gap-5">
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>
                      Step 3: Independent integrity analysis for v
                      {createdVersion.versionNumber}
                    </CardTitle>
                    <p className="mt-1 text-[13px] text-muted">
                      Analysis evaluates only this snapshot&apos;s normalised
                      records. Previous versions and their issues remain
                      unchanged.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setRulesStepActive(false);
                        setMappingActive(true);
                      }}
                    >
                      Back to mapping
                    </Button>
                    <Button
                      size="sm"
                      disabled={runningAnalysis}
                      onClick={() => void handleAnalyzeCreatedVersion()}
                    >
                      <Play size={14} strokeWidth={1.75} />
                      <span>
                        {runningAnalysis
                          ? 'Analysing snapshot...'
                          : 'Run version analysis'}
                      </span>
                    </Button>
                  </div>
                </CardHeader>

                {normalisationResult ? (
                  <div className="mb-4 grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-3">
                    <div className="rounded-control border border-border bg-bg p-3">
                      <p className="text-muted">Normalised records</p>
                      <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">
                        {normalisationResult.normalisedCount}
                      </p>
                    </div>
                    <div className="rounded-control border border-border bg-bg p-3">
                      <p className="text-muted">Correlated transactions</p>
                      <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">
                        {normalisationResult.correlation.totalTransactions}
                      </p>
                    </div>
                    <div className="rounded-control border border-border bg-bg p-3">
                      <p className="text-muted">Services detected</p>
                      <p className="mt-0.5 font-mono text-[13px] text-text">
                        {normalisationResult.correlation.servicesDetected.join(
                          ', ',
                        ) || '—'}
                      </p>
                    </div>
                  </div>
                ) : null}

                {completedRun ? (
                  <div className="rounded-card border border-brand-600/40 bg-brand-50/40 p-4 text-[13px]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <CheckCircle2
                          size={18}
                          strokeWidth={1.75}
                          className="text-state-pass"
                        />
                        <span className="font-semibold text-text">
                          Version v{createdVersion.versionNumber} analysed —{' '}
                          {completedRun.issuesFound} issue(s) detected
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href={`/projects/${project.id}/versions/${createdVersion.id}`}
                        >
                          <Button variant="secondary" size="sm">
                            Open version details
                          </Button>
                        </Link>
                        {createdVersion.parentVersionId ? (
                          <Button
                            size="sm"
                            onClick={() =>
                              handleSelectComparePair(
                                createdVersion.parentVersionId!,
                                createdVersion.id,
                              )
                            }
                          >
                            Compare with v
                            {createdVersion.parentVersionNumber ?? 'previous'}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : null}
              </Card>

              <RulesManager
                projectId={project.id}
                role={project.role}
                selectableForRun
                selectedRuleIds={selectedRuleIds}
                onSelectedRuleIdsChange={setSelectedRuleIds}
              />
            </div>
          ) : (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Upload new project version snapshot</CardTitle>
                  <p className="mt-1 text-[13px] text-muted">
                    Upload a complete ZIP dataset snapshot with a unique semantic
                    version number. Field mappings from the parent version are
                    carried forward automatically when filenames match.
                  </p>
                </div>
              </CardHeader>

              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Input
                    label="Semantic version *"
                    placeholder="e.g. 1.0.0 or 1.2.0-rc.1"
                    value={versionNumber}
                    onChange={(e) => setVersionNumber(e.target.value)}
                    helperText="Follows SemVer (MAJOR.MINOR.PATCH)"
                  />
                  <Input
                    label="Release title"
                    placeholder="e.g. Ledger rounding hotfix"
                    value={releaseTitle}
                    onChange={(e) => setReleaseTitle(e.target.value)}
                  />
                  <Input
                    label="Release tag"
                    placeholder="e.g. release, hotfix, rc"
                    value={releaseTag}
                    onChange={(e) => setReleaseTag(e.target.value)}
                  />
                  <Input
                    label="Commit / build reference"
                    placeholder="Optional git SHA or build ID"
                    value={commitSha}
                    onChange={(e) => setCommitSha(e.target.value)}
                  />
                  {versions.length > 0 ? (
                    <Select
                      label="Base / parent version"
                      value={parentVersionId}
                      onChange={(e) => setParentVersionId(e.target.value)}
                      options={[
                        { value: '', label: 'None (standalone baseline)' },
                        ...versions.map((v) => ({
                          value: v.id,
                          label: `v${v.versionNumber}${v.releaseTitle ? ` — ${v.releaseTitle}` : ''}`,
                        })),
                      ]}
                    />
                  ) : null}
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="version-release-notes"
                    className="text-[13px] font-medium leading-5 text-text"
                  >
                    Release details / changelog
                  </label>
                  <textarea
                    id="version-release-notes"
                    rows={3}
                    placeholder="Describe service changes, bug fixes, or dataset scope in this version..."
                    value={releaseNotes}
                    onChange={(e) => setReleaseNotes(e.target.value)}
                    className="w-full rounded-control border border-border bg-surface px-3 py-2 text-[14px] text-text placeholder:text-faint focus:border-brand-600 focus:outline-none"
                  />
                </div>

                <UploadDropzone
                  files={selectedFiles}
                  onFilesChange={setSelectedFiles}
                  disabled={creating}
                  zipOnly
                />

                <label className="flex items-center gap-2 text-[13px] text-muted">
                  <input
                    type="checkbox"
                    checked={allowUnmappedFields}
                    onChange={(e) => setAllowUnmappedFields(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-brand-600"
                  />
                  <span>
                    Allow custom field names during upload validation (map in
                    next step)
                  </span>
                </label>

                {createErrorMsg ? (
                  <div
                    role="alert"
                    className="rounded-card border border-status-open bg-status-open-bg p-4 text-[13px]"
                  >
                    <div className="flex items-center gap-2 font-semibold text-status-open">
                      <OctagonAlert size={16} strokeWidth={1.75} />
                      <span>{createErrorMsg}</span>
                    </div>
                    {createErrorDetails.length > 0 ? (
                      <ul className="mt-2 list-disc pl-5 text-text">
                        {createErrorDetails.map((d, idx) => (
                          <li key={idx}>
                            {d.file ? (
                              <span className="font-mono font-semibold">
                                {d.file}
                              </span>
                            ) : null}
                            {d.field ? (
                              <span className="font-mono"> ({d.field})</span>
                            ) : null}
                            {d.file || d.field ? ': ' : ''}
                            {d.message}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex justify-end">
                  <Button
                    disabled={
                      creating ||
                      selectedFiles.length === 0 ||
                      !versionNumber.trim()
                    }
                    onClick={() => void handleCreateVersion()}
                  >
                    {creating
                      ? 'Uploading & validating snapshot...'
                      : 'Create version & continue'}
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      ) : null}

      {/* TAB 3: VERSION COMPARISON & REGRESSION TRACKING */}
      {activeTab === 'compare' ? (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Compare project versions</CardTitle>
                <p className="mt-0.5 text-[13px] text-muted">
                  Logical issue matching across snapshots by rule, transaction,
                  and category (never by generated issue IDs). Missing findings
                  are verified against target records and rule status before
                  marking resolved.
                </p>
              </div>
            </CardHeader>

            {analysedVersions.length < 2 ? (
              <p className="text-[13px] text-muted">
                At least two analysed project versions are required to compare
                snapshots.
              </p>
            ) : (
              <div className="flex flex-wrap items-end gap-4">
                <div className="min-w-[220px] flex-1">
                  <Select
                    label="Base version (before)"
                    value={baseVersionId}
                    onChange={(e) => setBaseVersionId(e.target.value)}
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
                    setBaseVersionId(targetVersionId);
                    setTargetVersionId(prevBase);
                  }}
                >
                  <ArrowLeftRight size={15} strokeWidth={1.75} />
                  <span>Swap</span>
                </Button>
                <div className="min-w-[220px] flex-1">
                  <Select
                    label="Target version (after)"
                    value={targetVersionId}
                    onChange={(e) => setTargetVersionId(e.target.value)}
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
                  onClick={() =>
                    void runComparison(baseVersionId, targetVersionId)
                  }
                >
                  {comparing ? 'Comparing...' : 'Compare'}
                </Button>
              </div>
            )}

            {baseVersionId &&
            targetVersionId &&
            baseVersionId === targetVersionId ? (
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
            <div className="flex flex-col gap-6">
              {/* Rule / config change notice */}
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
                        <span className="font-mono font-semibold">
                          {rc.name}
                        </span>{' '}
                        ({rc.changeType}): {rc.details}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {/* Comparison metric cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <Card className="p-4">
                  <p className="text-[12px] text-muted">Resolved (verified)</p>
                  <p className="mt-1 font-mono text-[22px] font-semibold text-status-resolved tabular-nums">
                    {comparison.summary.resolvedCount}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-[12px] text-muted">Unverified missing</p>
                  <p className="mt-1 font-mono text-[22px] font-semibold text-severity-medium tabular-nums">
                    {comparison.summary.unverifiedMissingCount}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-[12px] text-muted">Persistent</p>
                  <p className="mt-1 font-mono text-[22px] font-semibold text-text tabular-nums">
                    {comparison.summary.persistentCount}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-[12px] text-muted">Newly detected</p>
                  <p className="mt-1 font-mono text-[22px] font-semibold text-status-open tabular-nums">
                    {comparison.summary.newlyDetectedCount}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-[12px] text-muted">Changed</p>
                  <p className="mt-1 font-mono text-[22px] font-semibold text-brand-600 tabular-nums">
                    {comparison.summary.changedCount}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-[12px] text-muted">Pass rate delta</p>
                  <p
                    className={cn(
                      'mt-1 font-mono text-[22px] font-semibold tabular-nums',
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

              {/* Transaction snapshot delta summary */}
              <Card className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
                  <div className="font-medium text-text">
                    Dataset transaction coverage: v
                    {comparison.baseVersion.versionNumber} (
                    {comparison.transactionDelta.baseTransactionCount}) vs v
                    {comparison.targetVersion.versionNumber} (
                    {comparison.transactionDelta.targetTransactionCount})
                  </div>
                  <div className="flex flex-wrap gap-3 font-mono text-[12px] text-muted tabular-nums">
                    <span>Common: {comparison.transactionDelta.commonCount}</span>
                    <span>
                      Added: +{comparison.transactionDelta.addedCount}
                    </span>
                    <span>
                      Removed: -{comparison.transactionDelta.removedCount}
                    </span>
                  </div>
                </div>
              </Card>

              {/* Diff category tabs */}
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

              {/* Resolved Issues */}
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
                            href={`/projects/${project.id}/issues/${item.issue.issueId}`}
                            className="font-mono text-[12px] text-brand-600 hover:underline"
                          >
                            Base {item.issue.issueCode}
                          </Link>
                        </div>
                        <p className="mt-1 text-muted">
                          {item.issue.description}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-3 font-mono text-[12px] text-muted">
                          <span>
                            TXN:{' '}
                            <Link
                              href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(item.issue.transactionId)}&datasetId=${comparison.targetVersion.datasetId}`}
                              className="text-brand-600 hover:underline"
                            >
                              {item.issue.transactionId}
                            </Link>
                          </span>
                          <span>
                            Category:{' '}
                            {ISSUE_CATEGORY_LABELS[item.issue.category]}
                          </span>
                          <span>Key: {item.logicalKey}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}

              {/* Unverified Missing Issues */}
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
                    These issues appeared in v
                    {comparison.baseVersion.versionNumber} and did not appear in
                    v{comparison.targetVersion.versionNumber}, but are{' '}
                    <span className="font-semibold text-text">
                      not marked resolved
                    </span>{' '}
                    because the transaction, rule evaluation, or evidence was
                    missing or inconclusive.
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
                            href={`/projects/${project.id}/issues/${item.issue.issueId}`}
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

              {/* Newly Detected Issues */}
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
                            href={`/projects/${project.id}/issues/${item.issue.issueId}`}
                            className="font-mono text-[12px] text-brand-600 hover:underline"
                          >
                            Target {item.issue.issueCode}
                          </Link>
                        </div>
                        <p className="mt-1 text-muted">
                          {item.issue.description}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-3 font-mono text-[12px] text-muted">
                          <span>
                            TXN:{' '}
                            <Link
                              href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(item.issue.transactionId)}&datasetId=${comparison.targetVersion.datasetId}`}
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

              {/* Changed Issues */}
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
                              href={`/projects/${project.id}/issues/${item.base.issueId}`}
                              className="text-muted hover:underline"
                            >
                              v{comparison.baseVersion.versionNumber}{' '}
                              {item.base.issueCode}
                            </Link>
                            <Link
                              href={`/projects/${project.id}/issues/${item.target.issueId}`}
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

              {/* Persistent Issues */}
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
                                href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(item.target.transactionId)}&datasetId=${comparison.targetVersion.datasetId}`}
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
                                href={`/projects/${project.id}/issues/${item.base.issueId}`}
                                className="mr-3 text-muted hover:underline"
                              >
                                {item.base.issueCode}
                              </Link>
                              <Link
                                href={`/projects/${project.id}/issues/${item.target.issueId}`}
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
      ) : null}
    </AppShell>
  );
}

export default function ProjectVersionsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
          Loading project versions...
        </div>
      }
    >
      <VersionsPageInner />
    </Suspense>
  );
}
