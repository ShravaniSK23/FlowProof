'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FolderPlus, Layers, Plus } from 'lucide-react';
import {
  ENVIRONMENT_LABELS,
  PROJECT_ENVIRONMENTS,
  ROLE_LABELS,
  type ProjectEnvironment,
  type ProjectSummary,
} from '@flowproof/shared';
import { TopBar } from '@/components/projects/TopBar';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Input,
  Select,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import { ApiClientError, projectsApi } from '@/services/api-client';

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] =
    useState<ProjectEnvironment>('DEVELOPMENT');
  const [workflowText, setWorkflowText] = useState(
    'Payment, Order, Ledger, Webhook',
  );
  const [currency, setCurrency] = useState('INR');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setLoadingProjects(true);
    try {
      const res = await projectsApi.list();
      setProjects(res.projects);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      addToast('error', 'Failed to load projects.');
    } finally {
      setLoadingProjects(false);
    }
  }, [addToast, router]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadProjects();
  }, [authLoading, user, router, loadProjects]);

  const handleCreateProject = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    if (name.trim().length < 2) {
      setFormError('Project name must be at least 2 characters.');
      return;
    }

    const workflow = workflowText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (workflow.length === 0) {
      setFormError('Specify at least one service in the transaction workflow.');
      return;
    }

    setCreating(true);
    try {
      const res = await projectsApi.create({
        name: name.trim(),
        description: description.trim() || undefined,
        environment,
        workflow,
        currency: currency.trim().toUpperCase() || 'INR',
      });
      setProjects((prev) => [res.project, ...prev]);
      setModalOpen(false);
      setName('');
      setDescription('');
      addToast('success', `Project "${res.project.name}" created.`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.details?.[0]?.message ?? err.message);
      } else {
        setFormError('Could not create project.');
      }
    } finally {
      setCreating(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading workspace...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      <TopBar />

      <main className="mx-auto w-full max-w-[1280px] flex-1 p-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-semibold leading-8">
              Your projects
            </h1>
            <p className="mt-1 text-[14px] text-muted">
              Select a project to inspect transaction integrity or manage team
              members.
            </p>
          </div>
          <Button onClick={() => setModalOpen(true)}>
            <Plus size={16} strokeWidth={1.75} />
            <span>New project</span>
          </Button>
        </div>

        {loadingProjects ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-36 animate-pulse rounded-card border border-border bg-surface p-4"
              />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <EmptyState
            icon={<Layers size={22} strokeWidth={1.75} />}
            title="No projects yet"
            description="Create your first project to define a transaction workflow and invite teammates."
            action={
              <Button onClick={() => setModalOpen(true)}>
                <FolderPlus size={16} strokeWidth={1.75} />
                <span>Create your first project</span>
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                className="block transition-colors duration-150"
              >
                <Card className="flex h-full flex-col justify-between gap-4 hover:border-brand-600">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-[16px] font-semibold text-text">
                        {project.name}
                      </h2>
                      <Badge className="border border-border bg-bg text-muted">
                        {ENVIRONMENT_LABELS[project.environment]}
                      </Badge>
                    </div>
                    {project.description ? (
                      <p className="mt-1.5 line-clamp-2 text-[13px] text-muted">
                        {project.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1.5 border-t border-border pt-3 text-[13px] text-muted">
                    <div className="flex items-center justify-between">
                      <span>Role</span>
                      <span className="font-medium text-text">
                        {ROLE_LABELS[project.role]}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Open issues</span>
                      <span className="font-mono tabular-nums text-text">
                        {project.openIssuesCount}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Last run</span>
                      <span className="text-[12px]">
                        {project.lastRunAt
                          ? new Date(project.lastRunAt).toLocaleString()
                          : 'No runs yet'}
                      </span>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New project"
        description="Configure your project environment and cross-service workflow."
      >
        <form onSubmit={handleCreateProject} className="flex flex-col gap-4">
          {formError ? (
            <div
              role="alert"
              className="rounded-control border border-status-open bg-status-open-bg px-3 py-2 text-[13px] text-status-open"
            >
              {formError}
            </div>
          ) : null}

          <Input
            label="Project name"
            placeholder="Acme Checkout"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <Input
            label="Description"
            placeholder="Payment, order, and ledger integrity checks"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Environment"
              value={environment}
              onChange={(e) =>
                setEnvironment(e.target.value as ProjectEnvironment)
              }
              options={PROJECT_ENVIRONMENTS.map((env) => ({
                value: env,
                label: ENVIRONMENT_LABELS[env],
              }))}
            />
            <Input
              label="Currency"
              placeholder="INR"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            />
          </div>

          <Input
            label="Transaction workflow (comma-separated services)"
            value={workflowText}
            onChange={(e) => setWorkflowText(e.target.value)}
            helperText="Example: Payment, Order, Ledger, Webhook"
          />

          <div className="mt-2 flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              disabled={creating}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create project'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
