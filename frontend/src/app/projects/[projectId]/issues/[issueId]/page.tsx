'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Clock,
  Eye,
  MessageSquarePlus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  hasProjectPermission,
  ISSUE_CATEGORY_LABELS,
  ISSUE_STATUS_META,
  ISSUE_STATUSES,
  type IssueDetailResponse,
  type IssueStatus,
  type ProjectSummary,
} from '@flowproof/shared';
import {
  EvidenceViewerDrawer,
  type EvidenceRecordPreview,
} from '@/components/issues/EvidenceViewerDrawer';
import { ExpectedActualDiff } from '@/components/issues/ExpectedActualDiff';
import { AppShell } from '@/components/projects/AppShell';
import { TransactionTimeline } from '@/components/timeline/TransactionTimeline';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  SeverityBadge,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import {
  analysisApi,
  ApiClientError,
  issuesApi,
  projectsApi,
} from '@/services/api-client';

export default function IssueDetailPage() {
  const { projectId, issueId } = useParams<{
    projectId: string;
    issueId: string;
  }>();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [detail, setDetail] = useState<IssueDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeEvidence, setActiveEvidence] =
    useState<EvidenceRecordPreview | null>(null);
  const [activeTab, setActiveTab] = useState<'notes' | 'history'>('notes');
  const [noteInput, setNoteInput] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [rerunning, setRerunning] = useState(false);

  const fetchDetail = useCallback(async () => {
    const [projRes, listRes, detailRes] = await Promise.all([
      projectsApi.get(projectId),
      projectsApi.list(),
      issuesApi.get(projectId, issueId),
    ]);
    setProject(projRes.project);
    setProjects(listRes.projects);
    setDetail(detailRes);
  }, [projectId, issueId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        await fetchDetail();
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setError(
          err instanceof ApiClientError ? err.message : 'Unable to load issue.',
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router, fetchDetail]);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading issue details...
      </div>
    );
  }

  if (error || !project || !detail) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg p-6">
        <Card className="max-w-md p-6">
          <h1 className="text-[18px] font-semibold text-status-open">
            Issue unavailable
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            {error ?? 'Issue not found.'}
          </p>
          <div className="mt-4">
            <Link href={`/projects/${projectId}/issues`}>
              <Button variant="secondary">Back to issues</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const { issue, violatedRule, diff, timeline, notes, history } = detail;
  const canInvestigate = hasProjectPermission(project.role, 'ISSUE_INVESTIGATE');
  const canRunAnalysis = hasProjectPermission(project.role, 'ANALYSIS_RUN');

  const handleStatusChange = async (newStatus: IssueStatus) => {
    if (newStatus === issue.status) return;
    setUpdatingStatus(true);
    try {
      await issuesApi.updateStatus(project.id, issue.id, { status: newStatus });
      await fetchDetail();
      addToast('success', `Issue marked as ${ISSUE_STATUS_META[newStatus].label}.`);
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update issue status.',
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAddNote = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const content = noteInput.trim();
    if (!content) return;
    setSubmittingNote(true);
    try {
      await issuesApi.addNote(project.id, issue.id, content);
      setNoteInput('');
      await fetchDetail();
      addToast('success', 'Investigation note added.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to add note.',
      );
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await issuesApi.deleteNote(project.id, issue.id, noteId);
      await fetchDetail();
      addToast('info', 'Note deleted.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to delete note.',
      );
    }
  };

  const handleRerunAnalysis = async () => {
    setRerunning(true);
    try {
      const runInfo = await analysisApi.getRun(project.id, issue.analysisRunId);
      const rerun = await analysisApi.run(project.id, {
        datasetId: runInfo.run.datasetId,
      });
      await fetchDetail();
      const autoRes = rerun.run.verification?.autoResolvedCount ?? 0;
      const reopened = rerun.run.verification?.reopenedCount ?? 0;
      addToast(
        'success',
        `Re-run finished (${rerun.run.issuesFound} issue(s) found, ${autoRes} auto-resolved, ${reopened} reopened).`,
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to re-run analysis.',
      );
    } finally {
      setRerunning(false);
    }
  };

  return (
    <AppShell project={project} projects={projects}>
      <nav
        aria-label="Breadcrumb"
        className="mb-3 flex items-center gap-1.5 text-[13px] text-muted"
      >
        <Link
          href={`/projects/${project.id}/issues`}
          className="hover:text-text hover:underline"
        >
          Issues
        </Link>
        <span>/</span>
        <span className="font-mono text-text">{issue.issueCode}</span>
      </nav>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-[14px] font-semibold text-muted">
              {issue.issueCode}
            </span>
            <SeverityBadge severity={issue.severity} />
            <StatusBadge status={issue.status} />
            <Badge className="border border-border bg-surface text-muted">
              {ISSUE_CATEGORY_LABELS[issue.category]}
            </Badge>
          </div>
          <h1 className="mt-1.5 text-[24px] font-semibold leading-8 text-text">
            {issue.title}
          </h1>
          <p className="mt-1 text-[14px] text-muted">{issue.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canInvestigate ? (
            <select
              aria-label="Update issue status"
              value={issue.status}
              disabled={updatingStatus}
              onChange={(e) =>
                void handleStatusChange(e.target.value as IssueStatus)
              }
              className="h-9 rounded-control border border-border bg-surface px-2.5 text-[13px] font-medium text-text"
            >
              {ISSUE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {ISSUE_STATUS_META[st].label}
                </option>
              ))}
            </select>
          ) : null}

          {canRunAnalysis ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={rerunning}
              onClick={() => void handleRerunAnalysis()}
            >
              <RefreshCw
                size={14}
                strokeWidth={1.75}
                className={rerunning ? 'animate-spin' : ''}
              />
              <span>{rerunning ? 'Re-running...' : 'Re-run analysis'}</span>
            </Button>
          ) : null}

          <Link
            href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(issue.transactionId)}`}
          >
            <Button variant="secondary" size="sm">
              <span>Open full timeline</span>
              <ArrowUpRight size={14} strokeWidth={1.75} />
            </Button>
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        <ExpectedActualDiff diff={diff} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Violated integrity rule</CardTitle>
              <ShieldAlert
                size={16}
                strokeWidth={1.75}
                className="text-muted"
                aria-hidden="true"
              />
            </CardHeader>
            {violatedRule ? (
              <div className="flex flex-col gap-2 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="text-muted">Rule</span>
                  <span className="font-medium text-text">
                    {violatedRule.name}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Rule key</span>
                  <span className="font-mono text-[12px] text-text">
                    {violatedRule.ruleKey}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Services</span>
                  <span className="font-mono text-[12px] text-text">
                    {[violatedRule.sourceService, violatedRule.targetService]
                      .filter(Boolean)
                      .join(' → ') || '—'}
                  </span>
                </div>
                {violatedRule.operator ? (
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Condition</span>
                    <span className="font-mono text-[12px] text-text">
                      {violatedRule.sourceField ?? '*'} {violatedRule.operator}{' '}
                      {violatedRule.targetField ?? ''}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-[13px] text-muted">
                Rule key: <span className="font-mono">{issue.ruleKey}</span>
              </p>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                Supporting records ({issue.evidence?.length ?? 0})
              </CardTitle>
            </CardHeader>
            {!issue.evidence || issue.evidence.length === 0 ? (
              <p className="text-[13px] text-muted">
                No supporting record snapshots attached.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-control border border-border bg-bg">
                {issue.evidence.map((ev, idx) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-medium text-text">
                        {ev.serviceName}
                      </span>
                      <span className="ml-2 text-[12px] text-muted">
                        Record #{idx + 1}
                        {ev.violatingFields.length > 0
                          ? ` • ${ev.violatingFields.join(', ')}`
                          : ''}
                      </span>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setActiveEvidence({
                          title: `${issue.issueCode} — ${ev.serviceName} evidence`,
                          serviceName: ev.serviceName,
                          violatingFields: ev.violatingFields,
                          payload: ev.recordSnapshot,
                        })
                      }
                    >
                      <Eye size={13} strokeWidth={1.75} />
                      <span>Inspect JSON</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>
              Mini timeline ({issue.transactionId})
            </CardTitle>
          </CardHeader>
          <TransactionTimeline
            projectId={project.id}
            events={timeline}
            onInspectEvidence={(rec) => setActiveEvidence(rec)}
            compact
          />
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Button
                variant={activeTab === 'notes' ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => setActiveTab('notes')}
              >
                Investigation notes ({notes.length})
              </Button>
              <Button
                variant={activeTab === 'history' ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => setActiveTab('history')}
              >
                History ({history.length})
              </Button>
            </div>
          </CardHeader>

          {activeTab === 'notes' ? (
            <div className="flex flex-col gap-4">
              {notes.length === 0 ? (
                <p className="text-[13px] text-muted">
                  No investigation notes recorded yet.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {notes.map((note) => (
                    <li
                      key={note.id}
                      className="rounded-control border border-border bg-bg p-3"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[12px] text-muted">
                        <span>
                          <span className="font-semibold text-text">
                            {note.authorName ?? 'Team member'}
                          </span>
                          {' • '}
                          <span className="font-mono tabular-nums">
                            {new Date(note.createdAt).toLocaleString()}
                          </span>
                        </span>
                        {canInvestigate ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteNote(note.id)}
                            aria-label="Delete investigation note"
                            className="rounded p-1 text-muted hover:text-status-open"
                          >
                            <Trash2 size={13} strokeWidth={1.75} />
                          </button>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-wrap text-[13px] text-text">
                        {note.content}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              {canInvestigate ? (
                <form
                  onSubmit={handleAddNote}
                  className="flex flex-col gap-2 border-t border-border pt-3"
                >
                  <label
                    htmlFor="investigation-note-input"
                    className="text-[12px] font-medium text-muted"
                  >
                    Add investigation note
                  </label>
                  <textarea
                    id="investigation-note-input"
                    rows={3}
                    placeholder="Document root cause findings, owner handoff, or fix verification..."
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    disabled={submittingNote}
                    className="w-full rounded-control border border-border bg-bg px-3 py-2 text-[13px] text-text placeholder:text-faint focus:border-brand-600 focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={submittingNote || !noteInput.trim()}
                    >
                      <MessageSquarePlus size={14} strokeWidth={1.75} />
                      <span>{submittingNote ? 'Posting...' : 'Post note'}</span>
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-control border border-border bg-bg">
              {history.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[13px]"
                >
                  <div className="flex items-center gap-2">
                    <Clock
                      size={14}
                      strokeWidth={1.75}
                      className="text-muted"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-text">{item.summary}</span>
                    {item.actorName ? (
                      <span className="text-[12px] text-muted">
                        by {item.actorName}
                      </span>
                    ) : null}
                  </div>
                  <span className="font-mono text-[12px] text-muted tabular-nums">
                    {new Date(item.timestamp).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <EvidenceViewerDrawer
        record={activeEvidence}
        onClose={() => setActiveEvidence(null)}
      />
    </AppShell>
  );
}
