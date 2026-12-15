'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState, type FormEvent } from 'react';
import { GitCommitHorizontal, Search } from 'lucide-react';
import type {
  CorrelatedTransactionSummary,
  ProjectSummary,
  TransactionTimelineResponse,
} from '@flowproof/shared';
import {
  EvidenceViewerDrawer,
  type EvidenceRecordPreview,
} from '@/components/issues/EvidenceViewerDrawer';
import { AppShell } from '@/components/projects/AppShell';
import { TransactionTimeline } from '@/components/timeline/TransactionTimeline';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import {
  ApiClientError,
  projectsApi,
  transactionsApi,
} from '@/services/api-client';

function TransactionsPageInner() {
  const { projectId } = useParams<{ projectId: string }>();
  const searchParams = useSearchParams();
  const queryTxnId = searchParams.get('transactionId') ?? '';
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [recentTxns, setRecentTxns] = useState<CorrelatedTransactionSummary[]>(
    [],
  );
  const [correlatedTotal, setCorrelatedTotal] = useState(0);
  const [correlatedPage, setCorrelatedPage] = useState(1);
  const [loadingMoreTxns, setLoadingMoreTxns] = useState(false);
  const [selectorFilter, setSelectorFilter] = useState('');
  const [searchInput, setSearchInput] = useState(queryTxnId);
  const [timeline, setTimeline] = useState<TransactionTimelineResponse | null>(
    null,
  );
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [activeEvidence, setActiveEvidence] =
    useState<EvidenceRecordPreview | null>(null);

  const loadTimelineFor = useCallback(
    async (txnId: string) => {
      const trimmed = txnId.trim();
      if (!trimmed) {
        setTimeline(null);
        setTimelineError(null);
        return;
      }
      setLoadingTimeline(true);
      setTimelineError(null);
      try {
        const res = await transactionsApi.timeline(projectId, trimmed);
        setTimeline(res);
      } catch (err) {
        setTimeline(null);
        setTimelineError(
          err instanceof ApiClientError
            ? err.message
            : `Could not load timeline for "${trimmed}".`,
        );
      } finally {
        setLoadingTimeline(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    const init = async () => {
      setLoadingPage(true);
      try {
        const [projRes, listRes, corrRes] = await Promise.all([
          projectsApi.get(projectId),
          projectsApi.list(),
          transactionsApi.correlated(projectId, { page: 1, limit: 50 }),
        ]);
        if (cancelled) return;
        setProject(projRes.project);
        setProjects(listRes.projects);
        setRecentTxns(corrRes.items);
        setCorrelatedTotal(corrRes.total);
        setCorrelatedPage(1);

        const target = queryTxnId || corrRes.items[0]?.transactionId || '';
        setSearchInput(target);
        if (target) {
          await loadTimelineFor(target);
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiClientError && err.status === 401) {
          router.replace('/login');
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, projectId, queryTxnId, router, loadTimelineFor]);

  const handleLoadMoreTransactions = async () => {
    if (loadingMoreTxns || recentTxns.length >= correlatedTotal) return;
    setLoadingMoreTxns(true);
    try {
      const nextPage = correlatedPage + 1;
      const res = await transactionsApi.correlated(projectId, {
        page: nextPage,
        limit: 50,
      });
      setRecentTxns((prev) => {
        const seen = new Set(prev.map((item) => item.transactionId));
        const additions = res.items.filter(
          (item) => !seen.has(item.transactionId),
        );
        return [...prev, ...additions];
      });
      setCorrelatedTotal(res.total);
      setCorrelatedPage(nextPage);
    } finally {
      setLoadingMoreTxns(false);
    }
  };

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (!trimmed) return;
    router.push(
      `/projects/${projectId}/transactions?transactionId=${encodeURIComponent(trimmed)}`,
    );
    void loadTimelineFor(trimmed);
  };

  if (authLoading || loadingPage) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading transaction explorer...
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
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold leading-8">
            Transaction timeline
          </h1>
          <p className="mt-1 text-[14px] text-muted">
            Search any transaction ID to trace chronological cross-service
            events, missing steps, and evidence.
          </p>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="flex w-full max-w-md items-end gap-2"
        >
          <div className="flex-1">
            <Input
              label="Transaction ID"
              placeholder="TXN1001"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="font-mono"
            />
          </div>
          <Button type="submit" disabled={loadingTimeline}>
            <Search size={15} strokeWidth={1.75} />
            <span>Search</span>
          </Button>
        </form>
      </div>

      {recentTxns.length > 0 ? (
        <div className="mb-6 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-muted">
              Correlated transactions ({recentTxns.length}
              {correlatedTotal > recentTxns.length
                ? ` of ${correlatedTotal}`
                : ''}
              ):
            </span>
            {recentTxns.length > 10 || selectorFilter.trim().length > 0 ? (
              <input
                type="search"
                aria-label="Filter correlated transactions"
                placeholder="Filter list..."
                value={selectorFilter}
                onChange={(e) => setSelectorFilter(e.target.value)}
                className="h-7 w-44 rounded-control border border-border bg-surface px-2.5 font-mono text-[12px] text-text placeholder:text-faint focus:border-brand-600 focus:outline-none"
              />
            ) : null}
          </div>
          <div className="flex max-h-32 flex-wrap items-center gap-2 overflow-y-auto pr-1">
            {recentTxns
              .filter((txn) => {
                const q = selectorFilter.trim().toLowerCase();
                return !q || txn.transactionId.toLowerCase().includes(q);
              })
              .map((txn) => (
                <button
                  key={txn.transactionId}
                  type="button"
                  onClick={() => {
                    setSearchInput(txn.transactionId);
                    void loadTimelineFor(txn.transactionId);
                  }}
                  className={`rounded-control border px-2.5 py-1 font-mono text-[12px] transition-colors ${
                    timeline?.transactionId === txn.transactionId
                      ? 'border-brand-600 bg-brand-50 text-brand-600'
                      : 'border-border bg-surface text-text hover:border-brand-600/50'
                  }`}
                >
                  {txn.transactionId}
                </button>
              ))}
            {recentTxns.length < correlatedTotal ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={loadingMoreTxns}
                onClick={() => void handleLoadMoreTransactions()}
              >
                {loadingMoreTxns ? 'Loading...' : 'Show more'}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {loadingTimeline ? (
        <Card>
          <p className="text-[13px] text-muted">
            Loading chronological timeline...
          </p>
        </Card>
      ) : timelineError ? (
        <Card className="border-status-open/50">
          <p role="alert" className="text-[14px] font-medium text-status-open">
            {timelineError}
          </p>
        </Card>
      ) : !timeline ? (
        <EmptyState
          icon={<GitCommitHorizontal size={22} strokeWidth={1.75} />}
          title="No transactions normalised yet"
          description="Upload and normalise a dataset first, then search by transaction ID to inspect its cross-service timeline."
          action={
            <Link href={`/projects/${project.id}/upload`}>
              <Button size="sm">Go to Upload</Button>
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-3">
                <CardTitle className="font-mono text-[18px]">
                  {timeline.transactionId}
                </CardTitle>
                <Badge
                  className={
                    timeline.summary.issueCount > 0
                      ? 'bg-status-open-bg text-status-open'
                      : 'bg-status-resolved-bg text-status-resolved'
                  }
                >
                  {timeline.summary.issueCount} issue
                  {timeline.summary.issueCount === 1 ? '' : 's'}
                </Badge>
                {timeline.summary.missingCount > 0 ? (
                  <Badge className="border border-dashed border-border bg-bg text-muted">
                    {timeline.summary.missingCount} missing expected
                  </Badge>
                ) : null}
              </div>

              {timeline.summary.primaryAmount !== undefined ? (
                <span className="font-mono text-[15px] font-semibold tabular-nums text-text">
                  {timeline.summary.primaryCurrency ?? ''}{' '}
                  {timeline.summary.primaryAmount.toLocaleString()}
                </span>
              ) : null}
            </CardHeader>

            <p className="rounded-control border border-border bg-bg px-3.5 py-2.5 text-[13px] text-text">
              <span className="font-semibold">Finding: </span>
              {timeline.summary.findingSummary}
            </p>
          </Card>

          <TransactionTimeline
            projectId={project.id}
            events={timeline.events}
            onInspectEvidence={(record) => setActiveEvidence(record)}
          />
        </div>
      )}

      <EvidenceViewerDrawer
        record={activeEvidence}
        onClose={() => setActiveEvidence(null)}
      />
    </AppShell>
  );
}

export default function ProjectTransactionsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
          Loading transactions...
        </div>
      }
    >
      <TransactionsPageInner />
    </Suspense>
  );
}
