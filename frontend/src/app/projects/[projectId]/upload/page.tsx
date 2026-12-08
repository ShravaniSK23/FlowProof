'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Database,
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
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import {
  formatBytes,
  UploadDropzone,
} from '@/components/upload/UploadDropzone';
import { FieldMapperStep } from '@/components/upload/FieldMapperStep';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/cn';
import {
  analysisApi,
  ApiClientError,
  datasetsApi,
  projectsApi,
} from '@/services/api-client';

export default function ProjectUploadPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [loading, setLoading] = useState(true);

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

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [datasetName, setDatasetName] = useState('');
  const [allowUnmappedFields, setAllowUnmappedFields] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [validationErrorMsg, setValidationErrorMsg] = useState<string | null>(
    null,
  );
  const [validationDetails, setValidationDetails] = useState<ApiErrorDetail[]>(
    [],
  );
  const [latestDataset, setLatestDataset] = useState<DatasetSummary | null>(
    null,
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, listRes, dsRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        datasetsApi.list(projectId),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      setDatasets(dsRes.datasets);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      addToast('error', 'Unable to load project upload workspace.');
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
    void loadData();
  }, [authLoading, user, router, loadData]);

  const handleUpload = async () => {
    if (!project || selectedFiles.length === 0) return;

    setUploading(true);
    setValidationErrorMsg(null);
    setValidationDetails([]);
    setLatestDataset(null);

    try {
      const res = await datasetsApi.upload(project.id, selectedFiles, {
        name: datasetName.trim() || undefined,
        allowUnmappedFields,
      });
      setLatestDataset(res.dataset);
      setDatasets((prev) => [res.dataset, ...prev]);
      setSelectedFiles([]);
      setDatasetName('');
      addToast(
        'success',
        `Dataset "${res.dataset.name}" validated (${res.dataset.recordCount} records).`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setValidationErrorMsg(err.message);
        setValidationDetails(err.details ?? []);
        addToast('error', 'Dataset validation failed.');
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
    try {
      const res = await analysisApi.run(project.id, {
        datasetId: rulesStepDataset.id,
        ruleIds: selectedRuleIds,
      });
      setCompletedRun(res.run);
      addToast(
        'success',
        `Integrity analysis completed: ${res.run.issuesFound} issue(s) found.`,
      );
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

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold leading-8">
            Upload transaction dataset
          </h1>
          <p className="mt-1 text-[14px] text-muted">
            Submit a ZIP archive or individual JSON files from your services for
            schema and identifier validation.
          </p>
        </div>
      </div>

      {/* Step progress header */}
      <nav
        aria-label="Upload workflow steps"
        className="mb-6 flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface px-4 py-3 text-[13px]"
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

      {!canUpload ? (
        <EmptyState
          icon={<OctagonAlert size={22} strokeWidth={1.75} />}
          title="Upload restricted to Developer role or higher"
          description="Your current project role is Viewer (read-only). Contact a Project Owner or Admin to upload datasets."
        />
      ) : rulesStepDataset ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-semibold text-text">
                Step 4 &amp; 5 — Configure rules &amp; run analysis (
                {rulesStepDataset.name})
              </h2>
              <p className="text-[13px] text-muted">
                Select or configure rules, then run deterministic integrity
                checks on {rulesStepDataset.recordCount} normalised records.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRulesStepDataset(null);
                  setCompletedRun(null);
                }}
              >
                Back to datasets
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
                <Link
                  href={`/projects/${project.id}/analysis?runId=${completedRun.id}`}
                >
                  <Button size="sm">Inspect run results</Button>
                </Link>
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
          datasetName={activeMappingDataset.name}
          defaultCurrency={project.currency}
          onBack={() => setActiveMappingDataset(null)}
          onNormalised={(result) => {
            setNormalisationResult(result);
            setDatasets((prev) =>
              prev.map((d) =>
                d.id === result.dataset.id ? result.dataset : d,
              ),
            );
            setActiveMappingDataset(null);
            setRulesStepDataset(result.dataset);
            setCompletedRun(null);
          }}
        />
      ) : (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Step 1 &amp; 2 — Upload &amp; validate files</CardTitle>
            </CardHeader>

            <div className="flex flex-col gap-4">
              <UploadDropzone
                files={selectedFiles}
                onFilesChange={(next) => {
                  setSelectedFiles(next);
                  setValidationErrorMsg(null);
                  setValidationDetails([]);
                }}
                disabled={uploading}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Dataset label (optional)"
                  placeholder="Checkout batch — Dec 8"
                  value={datasetName}
                  onChange={(e) => setDatasetName(e.target.value)}
                  disabled={uploading}
                />

                <div className="flex items-end pb-1">
                  <label className="flex cursor-pointer items-center gap-2 text-[13px] text-text">
                    <input
                      type="checkbox"
                      checked={allowUnmappedFields}
                      onChange={(e) => setAllowUnmappedFields(e.target.checked)}
                      disabled={uploading}
                      className="h-4 w-4 rounded border-border accent-brand-600"
                    />
                    <span>
                      Custom field names (defer required field checks to Step 3
                      mapping)
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  disabled={selectedFiles.length === 0 || uploading}
                  onClick={() => void handleUpload()}
                >
                  {uploading
                    ? 'Validating & storing...'
                    : 'Upload & validate'}
                </Button>
              </div>
            </div>
          </Card>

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

          {latestDataset ? (
            <Card className="border-status-resolved/60">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    size={18}
                    strokeWidth={1.75}
                    className="text-state-pass"
                    aria-hidden="true"
                  />
                  <CardTitle>
                    Validation passed — {latestDataset.name}
                  </CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-status-resolved-bg text-status-resolved">
                    {latestDataset.recordCount} records validated
                  </Badge>
                  <Button
                    size="sm"
                    onClick={() => setActiveMappingDataset(latestDataset)}
                  >
                    Continue to Step 3: Map fields
                  </Button>
                </div>
              </CardHeader>

              {latestDataset.warnings.length > 0 ? (
                <div className="mb-4 rounded-control border border-severity-medium bg-severity-medium-bg p-3 text-[13px]">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-severity-medium">
                    <AlertTriangle size={14} strokeWidth={1.75} />
                    <span>
                      {latestDataset.warnings.length} validation warning(s)
                    </span>
                  </div>
                  <ul className="list-disc pl-5 text-text">
                    {latestDataset.warnings.map((w, idx) => (
                      <li key={idx}>{w.message}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {latestDataset.sourceFiles &&
              latestDataset.sourceFiles.length > 0 ? (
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
                      {latestDataset.sourceFiles.map((sf) => (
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

      <div className="mt-8">
        <h2 className="mb-3 text-[16px] font-semibold text-text">
          Uploaded datasets ({datasets.length})
        </h2>
        {datasets.length === 0 ? (
          <EmptyState
            icon={<Database size={20} strokeWidth={1.75} />}
            title="No datasets uploaded yet"
            description="Upload a ZIP archive or JSON service files above to validate records."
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
                  {canUpload ? (
                    <TableHeaderCell className="text-right">
                      Action
                    </TableHeaderCell>
                  ) : null}
                </tr>
              </TableHead>
              <tbody>
                {datasets.map((ds) => (
                  <TableRow key={ds.id}>
                    <TableCell className="font-medium text-text">
                      {ds.name}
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
                    {canUpload ? (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setActiveMappingDataset(ds)}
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
                                setCompletedRun(null);
                              }}
                            >
                              Run checks
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableContainer>
        )}
      </div>
    </AppShell>
  );
}
