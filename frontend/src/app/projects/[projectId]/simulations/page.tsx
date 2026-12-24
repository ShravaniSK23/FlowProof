'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  HelpCircle,
  Info,
  OctagonAlert,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {
  hasProjectPermission,
  ISSUE_CATEGORY_LABELS,
  SIMULATION_OUTCOME_LABELS,
  type DatasetSummary,
  type ProjectSummary,
  type SimulationOutcome,
  type SimulationRunSummary,
  type SimulationScenarioDefinition,
  type SimulationScenarioKey,
} from '@flowproof/shared';
import { AppShell } from '@/components/projects/AppShell';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  Input,
  Select,
  SeverityBadge,
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/cn';
import {
  ApiClientError,
  datasetsApi,
  projectsApi,
  simulationsApi,
} from '@/services/api-client';

function getOutcomeBadge(outcome: SimulationOutcome) {
  const label = SIMULATION_OUTCOME_LABELS[outcome];
  if (outcome === 'DETECTED') {
    return (
      <Badge
        icon={<CheckCircle2 size={13} strokeWidth={1.75} />}
        className="bg-status-resolved-bg text-status-resolved"
      >
        {label}
      </Badge>
    );
  }
  if (outcome === 'INJECTION_FAILED') {
    return (
      <Badge
        icon={<OctagonAlert size={13} strokeWidth={1.75} />}
        className="bg-status-open-bg text-status-open"
      >
        {label}
      </Badge>
    );
  }
  if (outcome === 'INCONCLUSIVE') {
    return (
      <Badge
        icon={<HelpCircle size={13} strokeWidth={1.75} />}
        className="bg-severity-medium-bg text-severity-medium"
      >
        {label}
      </Badge>
    );
  }
  return (
    <Badge
      icon={<AlertTriangle size={13} strokeWidth={1.75} />}
      className="border border-border bg-bg text-muted"
    >
      {label}
    </Badge>
  );
}

interface InvestigationSuggestion {
  title: string;
  detail: string;
}

function getInvestigationAreas(
  run: SimulationRunSummary,
): InvestigationSuggestion[] {
  const outcome: SimulationOutcome =
    run.outcome ?? (run.detected ? 'DETECTED' : 'NOT_DETECTED');
  if (outcome === 'DETECTED') return [];

  const suggestions: InvestigationSuggestion[] = [];
  const targetSvc =
    run.expectedFindings?.targetService ??
    (typeof run.parameters.targetService === 'string'
      ? run.parameters.targetService
      : 'target service');

  if (outcome === 'INJECTION_FAILED') {
    suggestions.push({
      title: 'Target record or pre-condition check',
      detail: `Confirm whether transaction ${run.affectedTransactionId} contains a compatible "${targetSvc}" record in this baseline dataset (for example, an order not already FAILED, or a numeric amount differing from mutatedAmount).`,
    });
    suggestions.push({
      title: 'Service role mappings',
      detail: `If your dataset uses custom service names, verify project serviceMappings in Settings so "${targetSvc}" maps cleanly to the intended service.`,
    });
    return suggestions;
  }

  if (outcome === 'INCONCLUSIVE') {
    if ((run.actualFindings?.preexistingMatchingIssuesCount ?? 0) > 0) {
      suggestions.push({
        title: 'Choose a clean baseline transaction',
        detail: `${run.affectedTransactionId} may already violate this check in the baseline dataset. Testing against a transaction that passes baseline checks helps verify whether newly injected faults are caught.`,
      });
    } else {
      suggestions.push({
        title: 'Check prerequisite events & statuses',
        detail: `One or more relevant rules returned INCONCLUSIVE. Inspect ${run.affectedTransactionId}'s timeline to see whether upstream payment, counterpart service records, or numeric/timestamp fields are missing or still PENDING.`,
      });
    }
    suggestions.push({
      title: 'Verify service role resolution',
      detail: `Review how service names on ${run.affectedTransactionId} map to logical workflow roles (payment, order, ledger, webhook) in Settings.`,
    });
    return suggestions;
  }

  // NOT_DETECTED
  const expectedRuleCount = run.expectedFindings?.expectedRuleKeys.length ?? 0;
  if (expectedRuleCount === 0) {
    suggestions.push({
      title: 'No matching enabled rule evaluated',
      detail: `No enabled rule matched ${run.scenarioName} on "${targetSvc}". Check Settings → Rules to see whether the corresponding predefined rule is disabled or if a custom rule is needed.`,
    });
  } else {
    suggestions.push({
      title: 'Enabled rule configuration & thresholds',
      detail: `Relevant rule(s) (${run.expectedFindings?.expectedRuleKeys.join(', ')}) ran and passed. Consider checking rule thresholds (such as delay threshold seconds on DELAYED_EVENT) or expected service/field selectors in Settings → Rules.`,
    });
  }

  if (run.scenarioKey === 'DELAYED_EVENT') {
    suggestions.push({
      title: 'Delay duration vs threshold',
      detail: `Check whether the configured simulated delay (${String(run.parameters.delaySeconds ?? 'default')}s) exceeded the rule's delay threshold.`,
    });
  }

  suggestions.push({
    title: 'Transaction record attributes & mappings',
    detail: `Inspect ${run.affectedTransactionId}'s timeline and serviceMappings to check whether event_type, status, or service_name values align with what the rule expects.`,
  });

  return suggestions;
}

export default function ProjectSimulationsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [scenarios, setScenarios] = useState<SimulationScenarioDefinition[]>(
    [],
  );
  const [runs, setRuns] = useState<SimulationRunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [guideExpanded, setGuideExpanded] = useState(true);

  const [selectedKeys, setSelectedKeys] = useState<SimulationScenarioKey[]>([
    'DUPLICATE_WEBHOOK',
  ]);
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [targetService, setTargetService] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [delaySeconds, setDelaySeconds] = useState('600');
  const [mutatedAmount, setMutatedAmount] = useState('');
  const [expectedBehavior, setExpectedBehavior] = useState('');
  const [running, setRunning] = useState(false);

  const [inspectedRun, setInspectedRun] = useState<SimulationRunSummary | null>(
    null,
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, listRes, dsRes, scenRes, runsRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        datasetsApi.list(projectId),
        simulationsApi.listScenarios(projectId),
        simulationsApi.listRuns(projectId),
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
      setScenarios(scenRes.scenarios);
      setRuns(runsRes.runs);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      addToast('error', 'Failed to load failure simulation workspace.');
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
    void loadAll();
  }, [authLoading, user, router, loadAll]);

  const toggleScenario = (key: SimulationScenarioKey) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleRunSimulations = async () => {
    if (!project || !selectedDatasetId || selectedKeys.length === 0) return;

    setRunning(true);
    setInspectedRun(null);
    try {
      const delayVal = Number.parseInt(delaySeconds, 10);
      const amountVal = Number.parseFloat(mutatedAmount);

      const res = await simulationsApi.run(project.id, {
        datasetId: selectedDatasetId,
        scenarios: selectedKeys.map((key) => ({
          scenarioKey: key,
          targetService: targetService.trim() || undefined,
          transactionId: transactionId.trim() || undefined,
          delaySeconds:
            key === 'DELAYED_EVENT' && Number.isFinite(delayVal) && delayVal > 0
              ? delayVal
              : undefined,
          mutatedAmount:
            key === 'AMOUNT_MISMATCH' &&
            Number.isFinite(amountVal) &&
            amountVal > 0
              ? amountVal
              : undefined,
          expectedBehavior: expectedBehavior.trim() || undefined,
        })),
      });

      setRuns(res.runs);
      const detectedCount = res.runs.filter(
        (r) => (r.outcome ?? (r.detected ? 'DETECTED' : 'NOT_DETECTED')) === 'DETECTED',
      ).length;
      const otherCount = res.runs.length - detectedCount;
      addToast(
        'success',
        otherCount === 0
          ? `Ran ${res.runs.length} simulation(s): ${detectedCount}/${res.runs.length} detected newly injected faults.`
          : `Ran ${res.runs.length} simulation(s): ${detectedCount} detected, ${otherCount} not detected / inconclusive / failed.`,
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to execute simulation.',
      );
    } finally {
      setRunning(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading failure simulations...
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

  const canRunSimulations = hasProjectPermission(
    project.role,
    'SIMULATION_RUN',
  );
  const showDelayInput = selectedKeys.includes('DELAYED_EVENT');
  const showAmountInput = selectedKeys.includes('AMOUNT_MISMATCH');

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-5">
        <h1 className="text-[24px] font-semibold leading-8">
          Failure simulation
        </h1>
        <p className="mt-1 text-[14px] text-muted">
          Stress-test your project&apos;s integrity rules by injecting
          controlled failures into an isolated copy of a normalised dataset.
        </p>
      </div>

      {/* Isolation guarantee + Purpose / Workflow / Outcome Meaning Guide */}
      <Card className="mb-6 border-brand-600/30">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldCheck
              size={18}
              strokeWidth={1.75}
              className="mt-0.5 shrink-0 text-brand-600"
              aria-hidden="true"
            />
            <div className="text-[13px]">
              <p className="font-semibold text-text">
                Isolated copy guarantee — original records are never modified
              </p>
              <p className="mt-0.5 text-muted">
                Simulations are performed to verify whether your configured
                integrity rules and service mappings actually catch payment,
                ledger, order, and webhook failures before real incidents occur.
                All mutations run strictly in memory on a deep-cloned dataset
                copy—original uploaded files, baseline transaction records, and
                normal analysis issues remain completely untouched.
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setGuideExpanded((prev) => !prev)}
            aria-expanded={guideExpanded}
          >
            <span>{guideExpanded ? 'Hide workflow guide' : 'Show workflow guide'}</span>
            {guideExpanded ? (
              <ChevronUp size={14} strokeWidth={1.75} />
            ) : (
              <ChevronDown size={14} strokeWidth={1.75} />
            )}
          </Button>
        </div>

        {guideExpanded ? (
          <div className="mt-4 flex flex-col gap-4 border-t border-border pt-4">
            {/* 4-step workflow strip */}
            <div>
              <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
                How simulations work
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    step: '1',
                    title: 'Clone & check baseline',
                    desc: 'Deep-clones the dataset and records any pre-existing baseline issues on the target transaction.',
                  },
                  {
                    step: '2',
                    title: 'Inject controlled fault',
                    desc: 'Mutates only the isolated copy (e.g., removes a ledger record or alters an amount) and confirms injection succeeded.',
                  },
                  {
                    step: '3',
                    title: 'Run real Integrity Engine',
                    desc: 'Evaluates the mutated copy using your active project rules and serviceMappings.',
                  },
                  {
                    step: '4',
                    title: 'Compare new vs baseline',
                    desc: 'Checks whether genuinely new matching violations were introduced and computes the outcome.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="rounded-control border border-border bg-bg p-3 text-[12px]"
                  >
                    <div className="flex items-center gap-2 font-semibold text-text">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 font-mono text-[11px] text-white">
                        {item.step}
                      </span>
                      <span>{item.title}</span>
                    </div>
                    <p className="mt-1.5 leading-5 text-muted">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* What results mean */}
            <div>
              <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
                What outcomes mean
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-control border border-border bg-bg p-3 text-[12px]">
                  <div className="mb-1.5">{getOutcomeBadge('DETECTED')}</div>
                  <p className="text-muted">
                    Failure was injected cleanly and raised at least one newly
                    introduced issue matching the expected failure category.
                  </p>
                </div>
                <div className="rounded-control border border-border bg-bg p-3 text-[12px]">
                  <div className="mb-1.5">{getOutcomeBadge('NOT_DETECTED')}</div>
                  <p className="text-muted">
                    Failure was injected, baseline had no matching violation, and
                    relevant enabled rules passed without catching it.
                  </p>
                </div>
                <div className="rounded-control border border-border bg-bg p-3 text-[12px]">
                  <div className="mb-1.5">{getOutcomeBadge('INCONCLUSIVE')}</div>
                  <p className="text-muted">
                    Injection succeeded, but either the baseline already failed
                    this check or prerequisite events/fields were missing.
                  </p>
                </div>
                <div className="rounded-control border border-border bg-bg p-3 text-[12px]">
                  <div className="mb-1.5">
                    {getOutcomeBadge('INJECTION_FAILED')}
                  </div>
                  <p className="text-muted">
                    The scenario could not inject the requested mutation on this
                    transaction (for example, missing target record or identical value).
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </Card>

      {!canRunSimulations ? (
        <EmptyState
          icon={<OctagonAlert size={22} strokeWidth={1.75} />}
          title="Simulation restricted to Developer role or higher"
          description="Your current project role is Viewer (read-only)."
        />
      ) : datasets.length === 0 ? (
        <EmptyState
          icon={<FlaskConical size={22} strokeWidth={1.75} />}
          title="No normalised baseline dataset available"
          description="Upload and normalise a valid dataset first to run failure simulations against it."
          action={
            <Link href={`/projects/${project.id}/upload`}>
              <Button size="sm">Upload dataset</Button>
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>1. Select failure scenarios</CardTitle>
                <p className="mt-0.5 text-[13px] text-muted">
                  Choose one or more predefined failure conditions to inject
                  into isolated copies of the dataset.
                </p>
              </div>
              <Badge className="border border-border bg-bg text-muted">
                {selectedKeys.length} selected
              </Badge>
            </CardHeader>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {scenarios.map((scen) => {
                const checked = selectedKeys.includes(scen.key);
                return (
                  <label
                    key={scen.key}
                    className={cn(
                      'flex cursor-pointer flex-col justify-between gap-2 rounded-card border p-3.5 transition-colors duration-150',
                      checked
                        ? 'border-brand-600 bg-brand-50/40'
                        : 'border-border bg-surface hover:border-brand-600/50',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[14px] font-semibold text-text">
                        {scen.name}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleScenario(scen.key)}
                        className="mt-0.5 h-4 w-4 rounded border-border accent-brand-600"
                      />
                    </div>
                    <p className="text-[12px] leading-5 text-muted">
                      {scen.description}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="rounded-control border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] text-muted">
                        default: {scen.defaultTargetService}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>2. Configure parameters &amp; run</CardTitle>
                <p className="mt-0.5 text-[13px] text-muted">
                  Each new run replaces previous simulation results for this
                  project while keeping baseline data intact.
                </p>
              </div>
            </CardHeader>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Select
                label="Baseline dataset"
                value={selectedDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                options={datasets.map((d) => ({
                  value: d.id,
                  label: `${d.name} (${d.recordCount} records)`,
                }))}
              />

              <Input
                label="Target service (optional override)"
                placeholder="Uses scenario default (e.g. webhook, ledger)"
                value={targetService}
                onChange={(e) => setTargetService(e.target.value)}
              />

              <Input
                label="Affected transaction ID (optional)"
                placeholder="Auto-selects first transaction"
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
              />

              {showDelayInput ? (
                <Input
                  label="Simulated delay (seconds)"
                  type="number"
                  min={1}
                  max={86400}
                  value={delaySeconds}
                  onChange={(e) => setDelaySeconds(e.target.value)}
                />
              ) : null}

              {showAmountInput ? (
                <Input
                  label="Mutated amount (optional)"
                  type="number"
                  step="0.01"
                  placeholder="Auto-mutates if blank"
                  value={mutatedAmount}
                  onChange={(e) => setMutatedAmount(e.target.value)}
                />
              ) : null}

              <Input
                label="Expected behaviour (optional)"
                placeholder="Uses scenario default expectation"
                value={expectedBehavior}
                onChange={(e) => setExpectedBehavior(e.target.value)}
              />
            </div>

            <div className="mt-4 flex justify-end">
              <Button
                disabled={
                  selectedKeys.length === 0 || !selectedDatasetId || running
                }
                onClick={() => void handleRunSimulations()}
              >
                <Play size={15} strokeWidth={1.75} />
                <span>
                  {running
                    ? 'Running simulation...'
                    : `Run ${selectedKeys.length} simulation${selectedKeys.length === 1 ? '' : 's'}`}
                </span>
              </Button>
            </div>
          </Card>
        </div>
      )}

      <div className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-text">
            Simulation results ({runs.length})
          </h2>
          {runs.length > 0 ? (
            <span className="text-[12px] text-muted">
              Click Inspect to review expected vs actual findings, rule
              evaluations, and evidence references.
            </span>
          ) : null}
        </div>

        {runs.length === 0 ? (
          <EmptyState
            icon={<Info size={20} strokeWidth={1.75} />}
            title="No simulations executed yet"
            description="Select one or more scenarios above and run a simulation to verify integrity detection."
          />
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Scenario</TableHeaderCell>
                  <TableHeaderCell>Transaction</TableHeaderCell>
                  <TableHeaderCell>Injection</TableHeaderCell>
                  <TableHeaderCell>Expected vs Actual</TableHeaderCell>
                  <TableHeaderCell>Outcome</TableHeaderCell>
                  <TableHeaderCell>Executed</TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Inspection
                  </TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {runs.map((run) => {
                  const outcome: SimulationOutcome =
                    run.outcome ??
                    (run.detected ? 'DETECTED' : 'NOT_DETECTED');
                  const injSuccess = run.injectionSucceeded ?? true;
                  const newCount =
                    run.actualFindings?.newlyIntroducedIssuesCount ??
                    run.issuesFound;
                  return (
                    <TableRow key={run.id}>
                      <TableCell>
                        <div className="font-medium text-text">
                          {run.scenarioName}
                        </div>
                        <div className="font-mono text-[11px] text-muted">
                          target:{' '}
                          {run.expectedFindings?.targetService ??
                            (typeof run.parameters.targetService === 'string'
                              ? run.parameters.targetService
                              : 'default')}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-[13px]">
                        <Link
                          href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(run.affectedTransactionId)}&datasetId=${run.datasetId}`}
                          className="text-brand-600 hover:underline"
                        >
                          {run.affectedTransactionId}
                        </Link>
                      </TableCell>
                      <TableCell className="max-w-xs text-[12px]">
                        <Badge
                          className={
                            injSuccess
                              ? 'border border-border bg-bg text-text'
                              : 'bg-status-open-bg text-status-open'
                          }
                        >
                          {injSuccess ? 'Injected' : 'Injection failed'}
                        </Badge>
                        {run.mutationSummary ? (
                          <p className="mt-1 line-clamp-2 text-muted">
                            {run.mutationSummary}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-sm text-[12px]">
                        <p className="text-muted">
                          <span className="font-semibold text-text">
                            Expected:
                          </span>{' '}
                          {run.expectedBehavior}
                        </p>
                        <p className="mt-1 text-text">
                          <span className="font-semibold">Actual:</span>{' '}
                          {run.observedResult}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-muted">
                          New findings: {newCount} · Baseline issues:{' '}
                          {run.actualFindings?.baselineIssuesCount ?? 0}
                        </p>
                      </TableCell>
                      <TableCell>{getOutcomeBadge(outcome)}</TableCell>
                      <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                        {new Date(run.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setInspectedRun(run)}
                        >
                          Inspect ({run.evidenceReferences?.length ?? run.issuesFound})
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          </TableContainer>
        )}
      </div>

      {/* Detailed Simulation Inspection Dialog */}
      <Dialog
        open={Boolean(inspectedRun)}
        onClose={() => setInspectedRun(null)}
        title={
          inspectedRun
            ? `${inspectedRun.scenarioName} — ${inspectedRun.affectedTransactionId}`
            : 'Simulation details'
        }
        description={inspectedRun?.observedResult}
        className="max-w-3xl"
      >
        {inspectedRun
          ? (() => {
              const outcome: SimulationOutcome =
                inspectedRun.outcome ??
                (inspectedRun.detected ? 'DETECTED' : 'NOT_DETECTED');
              const suggestions = getInvestigationAreas(inspectedRun);
              const evidenceRefs = inspectedRun.evidenceReferences ?? [];

              return (
                <div className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1 text-[13px]">
                  {/* Outcome & Injection Status Summary */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-bg p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {getOutcomeBadge(outcome)}
                      <Badge
                        className={
                          inspectedRun.injectionSucceeded
                            ? 'border border-border bg-surface text-text'
                            : 'bg-status-open-bg text-status-open'
                        }
                      >
                        {inspectedRun.injectionSucceeded
                          ? 'Mutation injected'
                          : 'Mutation failed'}
                      </Badge>
                    </div>
                    <span className="font-mono text-[11px] text-muted">
                      Dataset: {inspectedRun.datasetName ?? inspectedRun.datasetId}
                    </span>
                  </div>

                  {inspectedRun.mutationSummary ? (
                    <div className="rounded-control border border-border bg-bg px-3 py-2 text-[12px]">
                      <span className="font-semibold text-text">
                        Mutation summary:{' '}
                      </span>
                      <span className="text-muted">
                        {inspectedRun.mutationSummary}
                      </span>
                    </div>
                  ) : null}

                  {/* Expected vs Actual Findings */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-control border border-border bg-bg p-3">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                        Expected findings
                      </p>
                      <p className="text-text">
                        {inspectedRun.expectedFindings?.expectedBehavior ??
                          inspectedRun.expectedBehavior}
                      </p>
                      {inspectedRun.expectedFindings ? (
                        <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px] text-muted">
                          <span>
                            target:{' '}
                            {inspectedRun.expectedFindings.targetService}
                          </span>
                          <span>·</span>
                          <span>
                            categories:{' '}
                            {inspectedRun.expectedFindings.expectedCategories
                              .map((c) => ISSUE_CATEGORY_LABELS[c] ?? c)
                              .join(', ')}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="rounded-control border border-border bg-bg p-3">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                        Actual findings
                      </p>
                      <p className="text-text">
                        {inspectedRun.actualFindings?.outcomeReason ??
                          inspectedRun.observedResult}
                      </p>
                      {inspectedRun.actualFindings ? (
                        <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-muted">
                          <span>
                            Baseline:{' '}
                            {inspectedRun.actualFindings.baselineIssuesCount}
                          </span>
                          <span>
                            New matches:{' '}
                            {inspectedRun.actualFindings.matchingNewIssuesCount}
                          </span>
                          <span>
                            Pre-existing matches:{' '}
                            {
                              inspectedRun.actualFindings
                                .preexistingMatchingIssuesCount
                            }
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Rule Evaluations (Baseline -> Simulated) */}
                  {inspectedRun.actualFindings &&
                  inspectedRun.actualFindings.ruleEvaluations.length > 0 ? (
                    <div>
                      <p className="mb-1.5 text-[12px] font-semibold text-text">
                        Integrity rule evaluations (Baseline → Simulated copy)
                      </p>
                      <div className="divide-y divide-border rounded-control border border-border bg-bg">
                        {inspectedRun.actualFindings.ruleEvaluations.map(
                          (ev) => (
                            <div
                              key={ev.ruleKey}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12px]"
                            >
                              <div>
                                <span className="font-medium text-text">
                                  {ev.ruleName}
                                </span>{' '}
                                <span className="font-mono text-[11px] text-muted">
                                  ({ev.ruleKey})
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 font-mono text-[11px]">
                                <Badge className="border border-border bg-surface text-muted">
                                  {ev.baselineOutcome}
                                </Badge>
                                <ArrowRight
                                  size={12}
                                  strokeWidth={1.75}
                                  className="text-muted"
                                />
                                <Badge
                                  className={
                                    ev.simulatedOutcome === 'FAIL'
                                      ? 'bg-status-open-bg text-status-open'
                                      : ev.simulatedOutcome === 'PASS'
                                        ? 'bg-status-resolved-bg text-status-resolved'
                                        : 'bg-severity-medium-bg text-severity-medium'
                                  }
                                >
                                  {ev.simulatedOutcome}
                                </Badge>
                              </div>
                            </div>
                          ),
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Possible Investigation Areas for missed/incomplete detections */}
                  {suggestions.length > 0 ? (
                    <div className="rounded-control border border-severity-medium/60 bg-severity-medium-bg/30 p-3.5">
                      <div className="mb-1.5 flex items-center gap-2 font-semibold text-text">
                        <HelpCircle
                          size={15}
                          strokeWidth={1.75}
                          className="text-severity-medium"
                        />
                        <span>Possible areas to investigate</span>
                      </div>
                      <p className="mb-2 text-[12px] text-muted">
                        These are common configuration or data checks to verify
                        against your project—they do not assume a single root
                        cause:
                      </p>
                      <ul className="flex flex-col gap-2 text-[12px]">
                        {suggestions.map((item) => (
                          <li key={item.title} className="text-text">
                            <span className="font-semibold">{item.title}:</span>{' '}
                            <span className="text-muted">{item.detail}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-2.5 flex flex-wrap gap-3 text-[12px]">
                        <Link
                          href={`/projects/${project.id}/settings`}
                          className="font-medium text-brand-600 hover:underline"
                        >
                          Open Settings &amp; Rules
                        </Link>
                        <Link
                          href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(inspectedRun.affectedTransactionId)}&datasetId=${inspectedRun.datasetId}`}
                          className="font-medium text-brand-600 hover:underline"
                        >
                          Inspect {inspectedRun.affectedTransactionId} baseline
                          timeline
                        </Link>
                      </div>
                    </div>
                  ) : null}

                  {/* Simulated & Baseline Issues */}
                  <div>
                    <p className="mb-1.5 text-[12px] font-semibold text-text">
                      Findings on simulated copy (
                      {inspectedRun.simulatedIssues.length})
                    </p>
                    {inspectedRun.simulatedIssues.length === 0 ? (
                      <p className="rounded-control border border-border bg-bg p-3 text-[12px] text-muted">
                        No integrity issues were raised on the simulated copy for
                        this transaction.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {inspectedRun.simulatedIssues.map((issue, idx) => (
                          <div
                            key={`${issue.ruleKey}-${idx}`}
                            className="rounded-control border border-border bg-bg p-3 text-[12px]"
                          >
                            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-text">
                                  {issue.title}
                                </span>
                                {issue.origin ? (
                                  <Badge
                                    className={
                                      issue.origin === 'NEW_IN_SIMULATION'
                                        ? 'bg-brand-50 text-brand-600'
                                        : 'border border-border bg-surface text-muted'
                                    }
                                  >
                                    {issue.origin === 'NEW_IN_SIMULATION'
                                      ? 'New in simulation'
                                      : 'Pre-existing in baseline'}
                                  </Badge>
                                ) : null}
                              </div>
                              <SeverityBadge severity={issue.severity} />
                            </div>
                            <p className="text-muted">{issue.description}</p>
                            <p className="mt-1 font-mono text-[11px] text-muted">
                              Expected: {issue.expectedBehavior}
                            </p>
                            <p className="font-mono text-[11px] text-text">
                              Actual: {issue.actualBehavior} (
                              {issue.evidenceCount} evidence record(s))
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Evidence References */}
                  {evidenceRefs.length > 0 ? (
                    <div>
                      <p className="mb-1.5 text-[12px] font-semibold text-text">
                        Relevant evidence references ({evidenceRefs.length})
                      </p>
                      <div className="divide-y divide-border rounded-control border border-border bg-bg">
                        {evidenceRefs.map((ref, idx) => (
                          <div
                            key={`${ref.ruleKey}-${ref.serviceName}-${ref.eventId ?? idx}`}
                            className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-[12px]"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-semibold text-text">
                                  {ref.serviceName}
                                </span>
                                <span className="font-mono text-muted">
                                  {ref.eventType} ({ref.status})
                                </span>
                                {ref.simulated ? (
                                  <Badge className="bg-brand-50 text-[10px] text-brand-600">
                                    Simulated
                                  </Badge>
                                ) : null}
                              </div>
                              {ref.simulationNote ? (
                                <p className="mt-0.5 text-[11px] text-muted">
                                  {ref.simulationNote}
                                </p>
                              ) : null}
                            </div>
                            <div className="text-right font-mono text-[11px] text-muted">
                              <div>
                                fields:{' '}
                                {ref.violatingFields.join(', ') || '—'}
                              </div>
                              {ref.eventId ? (
                                <div>event: {ref.eventId}</div>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-1 flex justify-end border-t border-border pt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setInspectedRun(null)}
                    >
                      Close
                    </Button>
                  </div>
                </div>
              );
            })()
          : null}
      </Dialog>
    </AppShell>
  );
}
