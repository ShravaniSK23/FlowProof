'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronRight,
  Database,
  GitBranch,
  OctagonAlert,
  Play,
} from 'lucide-react';
import {
  hasProjectPermission,
  type AnalysisRunSummary,
  type ApiErrorDetail,
  type DatasetNormalisationResult,
  type DatasetSummary,
  type ProjectSummary,
  type ProjectVersionStatus,
  type ProjectVersionSummary,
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
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { FieldMapperStep } from '@/components/upload/FieldMapperStep';
import { UnifiedUploadForm } from '@/components/upload/UnifiedUploadForm';
import { formatBytes } from '@/components/upload/UploadDropzone';
import { VersionComparisonPanel } from '@/components/versions/VersionComparisonPanel';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/cn';
import {
  analysisApi,
  ApiClientError,
  datasetsApi,
  projectsApi,
  versionsApi,
} from '@/services/api-client';

type LibraryTab = 'datasets' | 'versions' | 'compare';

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

function UploadPageInner() {
  const { projectId } = useParams<{ projectId: string }>();
  const searchParams = useSearchParams();
  const rawTabParam = searchParams.get('versionTab') ?? searchParams.get('tab');
  const initialBaseParam = searchParams.get('baseVersionId') ?? '';
  const initialTargetParam = searchParams.get('targetVersionId') ?? '';

  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [versions, setVersions] = useState<ProjectVersionSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Versioned ZIP upload state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [allowUnmappedFields, setAllowUnmappedFields] = useState(false);
  const [versionNumber, setVersionNumber] = useState('1.0.0');
  const [releaseTitle, setReleaseTitle] = useState('');
  const [releaseTag, setReleaseTag] = useState('');
  const [commitSha, setCommitSha] = useState('');
  const [parentVersionId, setParentVersionId] = useState('');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [uploading, setUploading] = useState(false);

  const [validationErrorMsg, setValidationErrorMsg] = useState<string | null>(
    null,
  );
  const [validationDetails, setValidationDetails] = useState<ApiErrorDetail[]>(
    [],
  );
  const [latestValidatedDataset, setLatestValidatedDataset] =
    useState<DatasetSummary | null>(null);
  const [latestValidatedVersion, setLatestValidatedVersion] =
    useState<ProjectVersionSummary | null>(null);

  // Shared Step 3 (Map) and Step 4-5 (Rules & Analysis) state
  const [activeMappingDataset, setActiveMappingDataset] =
    useState<DatasetSummary | null>(null);
  const [normalisationResult, setNormalisationResult] =
    useState<DatasetNormalisationResult | null>(null);
  const [rulesStepDataset, setRulesStepDataset] =
    useState<DatasetSummary | null>(null);
  const [selectedRuleIds, setSelectedRuleIds] = useState<string[] | undefined>(
    undefined,
  );
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [completedRun, setCompletedRun] = useState<AnalysisRunSummary | null>(
    null,
  );
  const [completedVersionAnalysis, setCompletedVersionAnalysis] =
    useState<ProjectVersionSummary | null>(null);

  // Dataset Library tabs & comparison selectors
  const [libraryTab, setLibraryTab] = useState<LibraryTab>(
    rawTabParam === 'compare'
      ? 'compare'
      : rawTabParam === 'datasets'
        ? 'datasets'
        : 'versions',
  );
  const [baseVersionId, setBaseVersionId] = useState(initialBaseParam);
  const [targetVersionId, setTargetVersionId] = useState(initialTargetParam);

  const versionByDatasetId = useMemo(
    () => new Map(versions.map((v) => [v.datasetId, v])),
    [versions],
  );
  const analysedVersions = useMemo(
    () => versions.filter((v) => v.analysisRunId !== null),
    [versions],
  );

  const syncVersionSelections = useCallback((verList: ProjectVersionSummary[]) => {
    if (verList.length > 0) {
      setVersionNumber((prev) =>
        prev === '1.0.0' ? suggestNextMinorSemver(verList) : prev,
      );
      setParentVersionId((prev) => prev || verList[0]!.id);
    }
    const analysed = verList.filter((v) => v.analysisRunId !== null);
    if (analysed.length >= 2) {
      setTargetVersionId((prev) => prev || analysed[0]!.id);
      setBaseVersionId((prev) => prev || analysed[1]!.id);
    } else if (verList.length >= 2) {
      setTargetVersionId((prev) => prev || verList[0]!.id);
      setBaseVersionId((prev) => prev || verList[1]!.id);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, listRes, dsRes, verRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        datasetsApi.list(projectId),
        versionsApi.list(projectId),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      setDatasets(dsRes.datasets);
      setVersions(verRes.versions);
      syncVersionSelections(verRes.versions);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      addToast('error', 'Unable to load project upload workspace.');
    } finally {
      setLoading(false);
    }
  }, [projectId, router, addToast, syncVersionSelections]);

  const refreshLibrary = useCallback(async () => {
    try {
      const [dsRes, verRes] = await Promise.all([
        datasetsApi.list(projectId),
        versionsApi.list(projectId),
      ]);
      setDatasets(dsRes.datasets);
      setVersions(verRes.versions);
      syncVersionSelections(verRes.versions);
    } catch {
      // Keep current library snapshot if silent background refresh fails
    }
  }, [projectId, syncVersionSelections]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadData();
  }, [authLoading, user, router, loadData]);

  useEffect(() => {
    if (rawTabParam === 'compare') {
      setLibraryTab('compare');
    } else if (rawTabParam === 'history') {
      setLibraryTab('versions');
    } else if (rawTabParam === 'datasets') {
      setLibraryTab('datasets');
    } else if (!loading && versions.length === 0 && datasets.length > 0) {
      setLibraryTab('datasets');
    }
    if (initialBaseParam) setBaseVersionId(initialBaseParam);
    if (initialTargetParam) setTargetVersionId(initialTargetParam);
  }, [
    rawTabParam,
    initialBaseParam,
    initialTargetParam,
    loading,
    versions.length,
    datasets.length,
  ]);

  useEffect(() => {
    if (loading || !project) return;
    if (
      rawTabParam === 'compare' ||
      rawTabParam === 'history' ||
      (typeof window !== 'undefined' &&
        (window.location.hash === '#dataset-library' ||
          window.location.hash === '#project-versions'))
    ) {
      document
        .getElementById('dataset-library')
        ?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [loading, project, rawTabParam]);

  const handleUploadVersion = async () => {
    if (!project || selectedFiles.length === 0) return;

    const zipFile = selectedFiles[0]!;
    if (
      !zipFile.name.toLowerCase().endsWith('.zip') ||
      selectedFiles.length !== 1
    ) {
      setValidationErrorMsg(
        'Each project version snapshot must be uploaded as a single complete .zip archive.',
      );
      setValidationDetails([]);
      return;
    }

    setUploading(true);
    setValidationErrorMsg(null);
    setValidationDetails([]);
    setLatestValidatedDataset(null);
    setLatestValidatedVersion(null);
    setNormalisationResult(null);

    try {
      const releaseDetails =
        commitSha.trim().length > 0 ? { commit: commitSha.trim() } : undefined;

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

      setLatestValidatedVersion(res.version);
      setLatestValidatedDataset(res.version.dataset);
      setSelectedFiles([]);
      setReleaseTitle('');
      setReleaseNotes('');
      setReleaseTag('');
      setCommitSha('');
      setVersionNumber(suggestNextMinorSemver([res.version, ...versions]));
      setParentVersionId(res.version.id);
      await refreshLibrary();
      addToast(
        'success',
        `Version v${res.version.versionNumber} validated (${res.version.dataset.recordCount} records).`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setValidationErrorMsg(err.message);
        setValidationDetails(err.details ?? []);
        addToast('error', 'Version snapshot validation failed.');
      } else {
        setValidationErrorMsg('Upload failed. Please check your connection.');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleRunStep5Analysis = async () => {
    if (!project || !rulesStepDataset) return;
    setRunningAnalysis(true);
    setCompletedVersionAnalysis(null);
    try {
      const linkedVersion = versionByDatasetId.get(rulesStepDataset.id);
      if (linkedVersion) {
        const res = await versionsApi.analyze(project.id, linkedVersion.id, {
          ruleIds: selectedRuleIds,
        });
        setCompletedRun(res.run);
        setCompletedVersionAnalysis(res.version);
        await refreshLibrary();
        addToast(
          'success',
          `Version v${res.version.versionNumber} analysed: ${res.run.issuesFound} issue(s) found.`,
        );
      } else {
        const res = await analysisApi.run(project.id, {
          datasetId: rulesStepDataset.id,
          ruleIds: selectedRuleIds,
        });
        setCompletedRun(res.run);
        addToast(
          'success',
          `Integrity analysis completed: ${res.run.issuesFound} issue(s) found.`,
        );
      }
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to execute integrity analysis.',
      );
    } finally {
      setRunningAnalysis(false);
    }
  };

  const handleCompareVersionsPair = (baseId: string, targetId: string) => {
    setBaseVersionId(baseId);
    setTargetVersionId(targetId);
    setLibraryTab('compare');
    document
      .getElementById('dataset-library')
      ?.scrollIntoView({ behavior: 'smooth' });
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading upload workspace...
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
  const activeStep5Version = rulesStepDataset
    ? versionByDatasetId.get(rulesStepDataset.id)
    : undefined;

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold leading-8">
            Upload &amp; dataset library
          </h1>
          <p className="mt-1 text-[14px] text-muted">
            Upload a ZIP dataset as a project version snapshot, map and
            normalise fields, run independent integrity checks, and compare
            versions.
          </p>
        </div>
      </div>

      {/* Unified Step Progress Header */}
      <nav
        aria-label="Upload workflow steps"
        className="mb-5 flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface px-4 py-2.5 text-[13px]"
      >
        {[
          {
            id: 1,
            label: 'Upload',
            active: !activeMappingDataset && !rulesStepDataset,
          },
          {
            id: 2,
            label: 'Validate',
            active: !activeMappingDataset && !rulesStepDataset,
          },
          {
            id: 3,
            label: 'Map fields',
            active: Boolean(activeMappingDataset),
          },
          {
            id: 4,
            label: 'Configure rules',
            active: Boolean(rulesStepDataset) && !completedRun,
          },
          {
            id: 5,
            label: 'Run',
            active: Boolean(rulesStepDataset),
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

      {/* Primary Upload / Mapping / Analysis Workspace */}
      {!canUpload ? (
        <EmptyState
          icon={<OctagonAlert size={22} strokeWidth={1.75} />}
          title="Upload restricted to Developer role or higher"
          description="Your current project role is Viewer (read-only). You can inspect the dataset library and compare analysed versions below."
        />
      ) : rulesStepDataset ? (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-semibold text-text">
                Step 4 &amp; 5 — Configure rules &amp; run analysis (
                {activeStep5Version
                  ? `v${activeStep5Version.versionNumber}`
                  : rulesStepDataset.name}
                )
              </h2>
              <p className="text-[13px] text-muted">
                {activeStep5Version
                  ? `Independent analysis on ${rulesStepDataset.recordCount} normalised records in version v${activeStep5Version.versionNumber}. Previous versions remain unchanged.`
                  : `Select or configure rules, then run deterministic integrity checks on ${rulesStepDataset.recordCount} normalised records.`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRulesStepDataset(null);
                  setCompletedRun(null);
                  setCompletedVersionAnalysis(null);
                }}
              >
                Back to library
              </Button>
              <Button
                disabled={runningAnalysis}
                onClick={() => void handleRunStep5Analysis()}
              >
                <Play size={15} strokeWidth={1.75} />
                <span>
                  {runningAnalysis
                    ? 'Running analysis...'
                    : 'Run integrity analysis'}
                </span>
              </Button>
            </div>
          </div>

          {completedRun ? (
            <Card className="border-status-resolved/60">
              <CardHeader>
                <CardTitle>
                  Analysis complete — {completedRun.issuesFound} issue(s)
                  detected
                </CardTitle>
                <div className="flex flex-wrap gap-2">
                  {completedVersionAnalysis ? (
                    <Link
                      href={`/projects/${project.id}/versions/${completedVersionAnalysis.id}`}
                    >
                      <Button variant="secondary" size="sm">
                        View v{completedVersionAnalysis.versionNumber} details
                      </Button>
                    </Link>
                  ) : null}
                  {completedVersionAnalysis?.parentVersionId ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setRulesStepDataset(null);
                        handleCompareVersionsPair(
                          completedVersionAnalysis.parentVersionId!,
                          completedVersionAnalysis.id,
                        );
                      }}
                    >
                      Compare vs v
                      {completedVersionAnalysis.parentVersionNumber ??
                        'previous'}
                    </Button>
                  ) : null}
                  <Link
                    href={`/projects/${project.id}/analysis?runId=${completedRun.id}`}
                  >
                    <Button size="sm">Inspect run results</Button>
                  </Link>
                </div>
              </CardHeader>
              <p className="text-[13px] text-muted">
                Checked {completedRun.totalTransactions} transactions across{' '}
                {completedRun.checksPerformed} rule evaluations (
                {completedRun.checksPassed} passed, {completedRun.checksFailed}{' '}
                failed).
              </p>
            </Card>
          ) : null}

          <RulesManager
            projectId={project.id}
            role={project.role}
            selectableForRun
            selectedRuleIds={selectedRuleIds}
            onSelectedRuleIdsChange={setSelectedRuleIds}
            servicesHint={
              normalisationResult?.correlation.servicesDetected ??
              project.workflow
            }
          />
        </div>
      ) : activeMappingDataset ? (
        <FieldMapperStep
          projectId={project.id}
          datasetId={activeMappingDataset.id}
          datasetName={
            versionByDatasetId.get(activeMappingDataset.id)
              ? `v${versionByDatasetId.get(activeMappingDataset.id)!.versionNumber} — ${activeMappingDataset.name}`
              : activeMappingDataset.name
          }
          defaultCurrency={project.currency}
          onBack={() => setActiveMappingDataset(null)}
          onNormalised={(result) => {
            setNormalisationResult(result);
            setActiveMappingDataset(null);
            setRulesStepDataset(result.dataset);
            setCompletedRun(null);
            setCompletedVersionAnalysis(null);
            void refreshLibrary();
          }}
        />
      ) : (
        <div className="flex flex-col gap-5">
          <UnifiedUploadForm
            files={selectedFiles}
            onFilesChange={(next) => {
              setSelectedFiles(next);
              setValidationErrorMsg(null);
              setValidationDetails([]);
            }}
            uploading={uploading}
            allowUnmappedFields={allowUnmappedFields}
            onAllowUnmappedFieldsChange={setAllowUnmappedFields}
            versions={versions}
            versionNumber={versionNumber}
            onVersionNumberChange={setVersionNumber}
            releaseTitle={releaseTitle}
            onReleaseTitleChange={setReleaseTitle}
            releaseTag={releaseTag}
            onReleaseTagChange={setReleaseTag}
            commitSha={commitSha}
            onCommitShaChange={setCommitSha}
            parentVersionId={parentVersionId}
            onParentVersionIdChange={setParentVersionId}
            releaseNotes={releaseNotes}
            onReleaseNotesChange={setReleaseNotes}
            onSubmit={() => void handleUploadVersion()}
          />

          {validationErrorMsg ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-card border border-status-open bg-status-open-bg p-4"
            >
              <div className="flex items-start gap-2.5">
                <OctagonAlert
                  size={18}
                  strokeWidth={1.75}
                  className="mt-0.5 shrink-0 text-status-open"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <h2 className="text-[14px] font-semibold text-status-open">
                    {validationErrorMsg}
                  </h2>
                  {validationDetails.length > 0 ? (
                    <ul className="mt-2 flex flex-col gap-1.5 text-[13px] text-text">
                      {validationDetails.map((detail, idx) => (
                        <li
                          key={`${detail.file ?? 'err'}-${idx}`}
                          className="rounded-control border border-status-open/30 bg-surface px-3 py-1.5"
                        >
                          {detail.file ? (
                            <span className="mr-2 font-mono text-[12px] font-semibold text-status-open">
                              {detail.file}
                              {detail.field ? ` (${detail.field})` : ''}
                            </span>
                          ) : null}
                          <span>{detail.message}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {latestValidatedDataset ? (
            <Card className="border-status-resolved/60">
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircle2
                    size={18}
                    strokeWidth={1.75}
                    className="text-state-pass"
                    aria-hidden="true"
                  />
                  <CardTitle>
                    Validation passed —{' '}
                    {latestValidatedVersion
                      ? `v${latestValidatedVersion.versionNumber}`
                      : latestValidatedDataset.name}
                  </CardTitle>
                  {latestValidatedVersion ? (
                    <Badge className="border border-border bg-bg font-mono text-text">
                      Version Snapshot
                    </Badge>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-status-resolved-bg text-status-resolved">
                    {latestValidatedDataset.recordCount} records validated
                  </Badge>
                  {latestValidatedVersion ? (
                    <Link
                      href={`/projects/${project.id}/versions/${latestValidatedVersion.id}`}
                    >
                      <Button variant="secondary" size="sm">
                        Version details
                      </Button>
                    </Link>
                  ) : null}
                  <Button
                    size="sm"
                    onClick={() =>
                      setActiveMappingDataset(latestValidatedDataset)
                    }
                  >
                    Continue to Step 3: Map fields
                  </Button>
                </div>
              </CardHeader>

              {latestValidatedDataset.warnings.length > 0 ? (
                <div className="mb-4 rounded-control border border-severity-medium bg-severity-medium-bg p-3 text-[13px]">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-severity-medium">
                    <AlertTriangle size={14} strokeWidth={1.75} />
                    <span>
                      {latestValidatedDataset.warnings.length} validation
                      warning(s)
                    </span>
                  </div>
                  <ul className="list-disc pl-5 text-text">
                    {latestValidatedDataset.warnings.map((w, idx) => (
                      <li key={idx}>{w.message}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {latestValidatedDataset.sourceFiles &&
              latestValidatedDataset.sourceFiles.length > 0 ? (
                <TableContainer>
                  <Table>
                    <TableHead>
                      <tr>
                        <TableHeaderCell>File</TableHeaderCell>
                        <TableHeaderCell>Kind</TableHeaderCell>
                        <TableHeaderCell>Service</TableHeaderCell>
                        <TableHeaderCell>Records</TableHeaderCell>
                        <TableHeaderCell>Size</TableHeaderCell>
                        <TableHeaderCell>Detected fields</TableHeaderCell>
                      </tr>
                    </TableHead>
                    <tbody>
                      {latestValidatedDataset.sourceFiles.map((sf) => (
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
                          <TableCell className="font-mono text-[12px] text-muted">
                            {sf.detectedFields.length > 0
                              ? sf.detectedFields.join(', ')
                              : '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </tbody>
                  </Table>
                </TableContainer>
              ) : null}
            </Card>
          ) : null}

          {normalisationResult ? (
            <Card className="border-brand-600/50">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    size={18}
                    strokeWidth={1.75}
                    className="text-state-pass"
                    aria-hidden="true"
                  />
                  <CardTitle>
                    Normalised &amp; correlated —{' '}
                    {normalisationResult.dataset.name}
                  </CardTitle>
                </div>
                <Badge className="bg-brand-50 text-brand-600">
                  {normalisationResult.normalisedCount} records stored
                </Badge>
              </CardHeader>
              <div className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-3">
                <div className="rounded-control border border-border bg-bg p-3">
                  <p className="text-muted">Correlated transactions</p>
                  <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">
                    {normalisationResult.correlation.totalTransactions}
                  </p>
                </div>
                <div className="rounded-control border border-border bg-bg p-3">
                  <p className="text-muted">Cross-service matches</p>
                  <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">
                    {normalisationResult.correlation.crossServiceTransactions}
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
            </Card>
          ) : null}
        </div>
      )}

      {/* Unified Dataset Library */}
      <section
        id="dataset-library"
        aria-labelledby="dataset-library-heading"
        className="mt-8 border-t border-border pt-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="dataset-library-heading"
              className="text-[18px] font-semibold text-text"
            >
              Dataset Library
            </h2>
            <p className="mt-0.5 text-[13px] text-muted">
              Browse all uploaded datasets, versioned release snapshots, and
              cross-version regression comparisons.
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Dataset library views"
          className="mb-5 flex flex-wrap gap-1 border-b border-border"
        >
          {[
            {
              id: 'versions' as const,
              label: `Version History (${versions.length})`,
            },
            {
              id: 'datasets' as const,
              label: `All Datasets (${datasets.length})`,
            },
            {
              id: 'compare' as const,
              label: 'Compare Versions',
            },
          ].map((tab) => {
            const active = libraryTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLibraryTab(tab.id)}
                className={cn(
                  'border-b-2 px-4 py-2 text-[14px] font-medium transition-colors duration-150',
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

        {/* LIBRARY TAB 1: ALL DATASETS */}
        {libraryTab === 'datasets' ? (
          datasets.length === 0 ? (
            <EmptyState
              icon={<Database size={20} strokeWidth={1.75} />}
              title="No datasets uploaded yet"
              description="Use the uploader above to validate a new dataset or create a version snapshot."
            />
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell>Dataset</TableHeaderCell>
                    <TableHeaderCell>Type</TableHeaderCell>
                    <TableHeaderCell>Files</TableHeaderCell>
                    <TableHeaderCell>Records</TableHeaderCell>
                    <TableHeaderCell>Size</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Uploaded</TableHeaderCell>
                    <TableHeaderCell className="text-right">
                      Actions
                    </TableHeaderCell>
                  </tr>
                </TableHead>
                <tbody>
                  {datasets.map((ds) => {
                    const linkedVersion = versionByDatasetId.get(ds.id);
                    return (
                      <TableRow key={ds.id}>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-text">
                              {ds.name}
                            </span>
                            {linkedVersion ? (
                              <Link
                                href={`/projects/${project.id}/versions/${linkedVersion.id}`}
                              >
                                <Badge className="border border-brand-600/30 bg-brand-50 font-mono text-[11px] text-brand-600">
                                  v{linkedVersion.versionNumber}
                                </Badge>
                              </Link>
                            ) : (
                              <Badge className="border border-border bg-bg text-[11px] text-muted">
                                Unversioned
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-[12px]">
                          {ds.uploadType}
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          {ds.fileCount}
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          {ds.recordCount}
                        </TableCell>
                        <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                          {formatBytes(ds.totalSizeBytes)}
                        </TableCell>
                        <TableCell>
                          <Badge className="bg-status-resolved-bg text-status-resolved">
                            {ds.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                          {new Date(ds.createdAt).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            {linkedVersion ? (
                              <Link
                                href={`/projects/${project.id}/versions/${linkedVersion.id}`}
                              >
                                <Button variant="ghost" size="sm">
                                  Details
                                </Button>
                              </Link>
                            ) : null}
                            {canUpload ? (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    setActiveMappingDataset(ds);
                                    setRulesStepDataset(null);
                                  }}
                                >
                                  {ds.status === 'NORMALISED'
                                    ? 'Remap fields'
                                    : 'Map fields'}
                                </Button>
                                {ds.status === 'NORMALISED' ? (
                                  <Button
                                    size="sm"
                                    onClick={() => {
                                      setRulesStepDataset(ds);
                                      setActiveMappingDataset(null);
                                      setCompletedRun(null);
                                      setCompletedVersionAnalysis(null);
                                    }}
                                  >
                                    Run checks
                                  </Button>
                                ) : null}
                              </>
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

        {/* LIBRARY TAB 2: VERSION SNAPSHOTS (HISTORY) */}
        {libraryTab === 'versions' ? (
          versions.length === 0 ? (
            <EmptyState
              icon={<GitBranch size={20} strokeWidth={1.75} />}
              title="No version snapshots created yet"
              description="Upload a ZIP archive using the form above to create the initial project version snapshot."
              action={
                canUpload ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setActiveMappingDataset(null);
                      setRulesStepDataset(null);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    Upload first version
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
                            {canUpload ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  if (ver.dataset.status === 'NORMALISED') {
                                    setRulesStepDataset(ver.dataset);
                                    setActiveMappingDataset(null);
                                    setCompletedRun(null);
                                    setCompletedVersionAnalysis(null);
                                  } else {
                                    setActiveMappingDataset(ver.dataset);
                                    setRulesStepDataset(null);
                                  }
                                  window.scrollTo({
                                    top: 0,
                                    behavior: 'smooth',
                                  });
                                }}
                              >
                                {ver.dataset.status === 'NORMALISED'
                                  ? ver.analysisRunId
                                    ? 'Re-analyse'
                                    : 'Analyse'
                                  : 'Map fields'}
                              </Button>
                            ) : null}
                            {ver.analysisRunId && prevAnalysed ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  handleCompareVersionsPair(
                                    prevAnalysed.id,
                                    ver.id,
                                  )
                                }
                              >
                                <ArrowLeftRight size={13} strokeWidth={1.75} />
                                <span>v{prevAnalysed.versionNumber}</span>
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

        {/* LIBRARY TAB 3: COMPARE VERSIONS */}
        {libraryTab === 'compare' ? (
          <VersionComparisonPanel
            projectId={project.id}
            analysedVersions={analysedVersions}
            baseVersionId={baseVersionId}
            targetVersionId={targetVersionId}
            onBaseVersionChange={setBaseVersionId}
            onTargetVersionChange={setTargetVersionId}
          />
        ) : null}
      </section>
    </AppShell>
  );
}

export default function ProjectUploadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
          Loading upload workspace...
        </div>
      }
    >
      <UploadPageInner />
    </Suspense>
  );
}
