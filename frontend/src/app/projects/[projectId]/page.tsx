'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, Settings, ShieldCheck, Users } from 'lucide-react';
import { ENVIRONMENT_LABELS, ROLE_LABELS, type ProjectSummary } from '@flowproof/shared';
import { AppShell } from '@/components/projects/AppShell';
import { Badge, Button, Card, CardHeader, CardTitle, EmptyState } from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import { ApiClientError, projectsApi } from '@/services/api-client';

export default function ProjectOverviewPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
        const [projRes, listRes] = await Promise.all([
          projectsApi.get(projectId),
          projectsApi.list(),
        ]);
        if (!cancelled) {
          setProject(projRes.project);
          setProjects(listRes.projects);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load project.',
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, projectId, router]);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading project...
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg p-6">
        <Card className="max-w-md p-6">
          <h1 className="text-[18px] font-semibold text-status-open">
            Access unavailable
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            {error ?? 'Project not found.'}
          </p>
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
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[24px] font-semibold leading-8">
              {project.name}
            </h1>
            <Badge className="border border-border bg-surface text-muted">
              {ENVIRONMENT_LABELS[project.environment]}
            </Badge>
            <Badge className="bg-brand-50 text-brand-600">
              {ROLE_LABELS[project.role]}
            </Badge>
          </div>
          {project.description ? (
            <p className="mt-1 text-[14px] text-muted">{project.description}</p>
          ) : null}
        </div>

        <Link href={`/projects/${project.id}/settings`}>
          <Button variant="secondary">
            <Settings size={15} strokeWidth={1.75} />
            <span>Project settings</span>
          </Button>
        </Link>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Configured workflow</CardTitle>
          </CardHeader>
          <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
            {project.workflow.map((service, index) => (
              <span key={`${service}-${index}`} className="flex items-center gap-1.5">
                <span className="rounded-control border border-border bg-bg px-2 py-0.5 font-mono text-[12px]">
                  {service}
                </span>
                {index < project.workflow.length - 1 ? (
                  <ArrowRight size={13} className="text-muted" aria-hidden="true" />
                ) : null}
              </span>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Currency &amp; retention</CardTitle>
          </CardHeader>
          <div className="flex flex-col gap-1 text-[13px] text-muted">
            <div className="flex justify-between">
              <span>Default currency</span>
              <span className="font-mono text-text">{project.currency}</span>
            </div>
            <div className="flex justify-between">
              <span>ZIP retention</span>
              <span className="font-mono tabular-nums text-text">
                {project.zipRetentionDays} days
              </span>
            </div>
            <div className="flex justify-between">
              <span>Record retention</span>
              <span className="font-mono tabular-nums text-text">
                {project.recordRetentionDays} days
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Team access</CardTitle>
            <Users size={16} strokeWidth={1.75} className="text-muted" />
          </CardHeader>
          <p className="text-[13px] text-muted">
            Manage project members and role permissions (`Owner`, `Admin`,
            `Developer`, `Viewer`).
          </p>
          <div className="mt-3">
            <Link href={`/projects/${project.id}/settings`}>
              <Button variant="secondary" size="sm">
                Manage members
              </Button>
            </Link>
          </div>
        </Card>
      </div>

      <EmptyState
        icon={<ShieldCheck size={22} strokeWidth={1.75} />}
        title="Dataset upload and integrity analysis begin in Phases 3–5"
        description="This project workspace is active with role-based access control and audit logging."
      />
    </AppShell>
  );
}
