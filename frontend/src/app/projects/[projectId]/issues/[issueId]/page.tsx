'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Eye, ShieldAlert } from 'lucide-react';
import {
  ISSUE_CATEGORY_LABELS,
  type IssueDetailResponse,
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
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import {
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
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [detail, setDetail] = useState<IssueDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeEvidence, setActiveEvidence] =
    useState<EvidenceRecordPreview | null>(null);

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
        const [projRes, listRes, detailRes] = await Promise.all([
          projectsApi.get(projectId),
          projectsApi.list(),
          issuesApi.get(projectId, issueId),
        ]);
        if (cancelled) return;
        setProject(projRes.project);
        setProjects(listRes.projects);
        setDetail(detailRes);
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
  }, [authLoading, user, projectId, issueId, router]);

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

  const { issue, violatedRule, diff, timeline } = detail;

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

        <Link
          href={`/projects/${project.id}/transactions?transactionId=${encodeURIComponent(issue.transactionId)}`}
        >
          <Button variant="secondary" size="sm">
            <span>Open full timeline</span>
            <ArrowUpRight size={14} strokeWidth={1.75} />
          </Button>
        </Link>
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
      </div>

      <EvidenceViewerDrawer
        record={activeEvidence}
        onClose={() => setActiveEvidence(null)}
      />
    </AppShell>
  );
}
