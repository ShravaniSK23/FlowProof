'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Info,
  OctagonAlert,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {
  hasProjectPermission,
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
      const detectedCount = res.runs.filter((r) => r.detected).length;
      addToast(
        'success',
        `Ran ${res.runs.length} simulation(s): ${detectedCount}/${res.runs.length} detected as expected.`,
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
          Test how FlowProof detects controlled failures on an isolated copy of
          your baseline dataset.
        </p>
      </div>

      {/* Baseline unchanged & data-driven scope banner */}
      <div className="mb-6 flex items-start gap-3 rounded-card border border-brand-600/40 bg-brand-50/70 p-3.5 text-[13px]">
        <ShieldCheck
          size={18}
          strokeWidth={1.75}
          className="mt-0.5 shrink-0 text-brand-600"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold text-text">
            Original dataset remains unchanged
          </p>
          <p className="mt-0.5 text-muted">
            Simulations are strictly data-driven and execute on an isolated
            copy. They do not shut down real services, inject network faults, or
            modify baseline transaction records.
          </p>
        </div>
      </div>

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
                  into the simulation copy.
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
                    <div className="pt-1">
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
              <CardTitle>2. Configure parameters &amp; run</CardTitle>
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
        <h2 className="mb-3 text-[16px] font-semibold text-text">
          Simulation results ({runs.length})
        </h2>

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
                  <TableHeaderCell>Expected</TableHeaderCell>
                  <TableHeaderCell>Observed</TableHeaderCell>
                  <TableHeaderCell>Outcome</TableHeaderCell>
                  <TableHeaderCell>Executed</TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Details
                  </TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {runs.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="font-medium text-text">
                      {run.scenarioName}
                    </TableCell>
                    <TableCell className="font-mono text-[13px]">
                      {run.affectedTransactionId}
                    </TableCell>
                    <TableCell className="max-w-xs text-[12px] text-muted">
                      {run.expectedBehavior}
                    </TableCell>
                    <TableCell className="max-w-sm text-[12px] text-text">
                      {run.observedResult}
                    </TableCell>
                    <TableCell>
                      {(() => {
                        const outcome: SimulationOutcome =
                          run.outcome ??
                          (run.detected ? 'DETECTED' : 'NOT_DETECTED');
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
                              icon={<Info size={13} strokeWidth={1.75} />}
                              className="bg-severity-medium-bg text-severity-medium"
                            >
                              {label}
                            </Badge>
                          );
                        }
                        return (
                          <Badge
                            icon={<OctagonAlert size={13} strokeWidth={1.75} />}
                            className="border border-border bg-bg text-muted"
                          >
                            {label}
                          </Badge>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                      {new Date(run.createdAt).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setInspectedRun(run)}
                      >
                        Evidence ({run.issuesFound})
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableContainer>
        )}
      </div>

      <Dialog
        open={Boolean(inspectedRun)}
        onClose={() => setInspectedRun(null)}
        title={
          inspectedRun
            ? `${inspectedRun.scenarioName} — ${inspectedRun.affectedTransactionId}`
            : 'Simulation evidence'
        }
        description={inspectedRun?.observedResult}
        className="max-w-2xl"
      >
        {inspectedRun ? (
          <div className="flex flex-col gap-3">
            {inspectedRun.mutationSummary ? (
              <div className="rounded-control border border-border bg-bg px-3 py-2 text-[12px] text-muted">
                <span className="font-semibold text-text">Mutation: </span>
                {inspectedRun.mutationSummary}
              </div>
            ) : null}
            {inspectedRun.simulatedIssues.length === 0 ? (
              <p className="text-[13px] text-muted">
                No integrity issues were raised on the simulated copy for this
                transaction.
              </p>
            ) : (
              inspectedRun.simulatedIssues.map((issue, idx) => (
                <div
                  key={`${issue.ruleKey}-${idx}`}
                  className="rounded-control border border-border bg-bg p-3 text-[13px]"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-semibold text-text">
                      {issue.title}
                    </span>
                    <SeverityBadge severity={issue.severity} />
                  </div>
                  <p className="text-muted">{issue.description}</p>
                  <p className="mt-1 font-mono text-[12px] text-muted">
                    Expected: {issue.expectedBehavior}
                  </p>
                  <p className="font-mono text-[12px] text-text">
                    Actual: {issue.actualBehavior} ({issue.evidenceCount}{' '}
                    evidence record(s))
                  </p>
                </div>
              ))
            )}
            <div className="mt-2 flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setInspectedRun(null)}
              >
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </AppShell>
  );
}
