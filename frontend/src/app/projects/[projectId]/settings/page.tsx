'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import {
  ENVIRONMENT_LABELS,
  hasProjectPermission,
  PROJECT_ENVIRONMENTS,
  ROLE_LABELS,
  USER_ROLES,
  type ProjectEnvironment,
  type ProjectMember,
  type ProjectSummary,
  type UserRole,
} from '@flowproof/shared';
import { AppShell } from '@/components/projects/AppShell';
import { RulesManager } from '@/components/rules/RulesManager';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Dialog,
  Input,
  Select,
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import {
  ApiClientError,
  membersApi,
  projectsApi,
} from '@/services/api-client';

type SettingsTab = 'general' | 'members' | 'rules';

export default function ProjectSettingsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [tab, setTab] = useState<SettingsTab>('members');
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // General form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] =
    useState<ProjectEnvironment>('DEVELOPMENT');
  const [currency, setCurrency] = useState('INR');
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('DEVELOPER');
  const [inviting, setInviting] = useState(false);

  // Delete confirmation state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projRes, listRes, membersRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        membersApi.list(projectId),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      setMembers(membersRes.members);
      setName(projRes.project.name);
      setDescription(projRes.project.description ?? '');
      setEnvironment(projRes.project.environment);
      setCurrency(projRes.project.currency);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load project settings.',
      );
    } finally {
      setLoading(false);
    }
  }, [projectId, router]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadData();
  }, [authLoading, user, router, loadData]);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
        Loading settings...
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg p-6">
        <Card className="max-w-md p-6">
          <h1 className="text-[18px] font-semibold text-status-open">
            Settings unavailable
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            {error ?? 'Project not found.'}
          </p>
        </Card>
      </div>
    );
  }

  const canManageProject = hasProjectPermission(project.role, 'PROJECT_MANAGE');
  const canManageMembers = hasProjectPermission(project.role, 'MEMBERS_MANAGE');
  const canDeleteProject = hasProjectPermission(project.role, 'PROJECT_DELETE');

  const assignableRoles = USER_ROLES.filter(
    (role) => project.role === 'PROJECT_OWNER' || role !== 'PROJECT_OWNER',
  );

  const handleSaveGeneral = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      const res = await projectsApi.update(project.id, {
        name: name.trim(),
        description: description.trim() || undefined,
        environment,
        currency: currency.trim().toUpperCase(),
      });
      setProject(res.project);
      addToast('success', 'Project settings updated.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update project settings.',
      );
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleInviteMember = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const res = await membersApi.add(project.id, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setMembers((prev) => [...prev, res.member]);
      setInviteEmail('');
      addToast('success', `Added ${res.member.name} as ${ROLE_LABELS[res.member.role]}.`);
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to invite member.',
      );
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: UserRole) => {
    try {
      const res = await membersApi.updateRole(project.id, memberId, role);
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? res.member : m)),
      );
      addToast('success', 'Member role updated.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to update role.',
      );
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await membersApi.remove(project.id, memberId);
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      addToast('info', 'Member removed from project.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to remove member.',
      );
    }
  };

  const handleDeleteProject = async () => {
    setDeleting(true);
    try {
      await projectsApi.remove(project.id);
      addToast('info', `Project "${project.name}" deleted.`);
      router.push('/dashboard');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to delete project.',
      );
      setDeleting(false);
    }
  };

  return (
    <AppShell project={project} projects={projects}>
      <div className="mb-6">
        <h1 className="text-[24px] font-semibold leading-8">
          Project settings
        </h1>
        <p className="mt-1 text-[14px] text-muted">
          Manage configuration and role-based team access for {project.name}.
        </p>
      </div>

      <div className="mb-5 flex gap-2 border-b border-border pb-2">
        <Button
          variant={tab === 'members' ? 'primary' : 'ghost'}
          size="sm"
          onClick={() => setTab('members')}
        >
          Members ({members.length})
        </Button>
        <Button
          variant={tab === 'rules' ? 'primary' : 'ghost'}
          size="sm"
          onClick={() => setTab('rules')}
        >
          Rules
        </Button>
        <Button
          variant={tab === 'general' ? 'primary' : 'ghost'}
          size="sm"
          onClick={() => setTab('general')}
        >
          General
        </Button>
      </div>

      {tab === 'rules' ? (
        <RulesManager projectId={project.id} role={project.role} />
      ) : tab === 'members' ? (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Invite member</CardTitle>
              {!canManageMembers ? (
                <Badge className="border border-border bg-bg text-muted">
                  Requires Admin or Owner
                </Badge>
              ) : null}
            </CardHeader>
            <form
              onSubmit={handleInviteMember}
              className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3"
            >
              <Input
                label="Registered user email"
                type="email"
                placeholder="teammate@company.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                disabled={!canManageMembers || inviting}
                required
              />
              <Select
                label="Role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as UserRole)}
                disabled={!canManageMembers || inviting}
                options={assignableRoles.map((role) => ({
                  value: role,
                  label: ROLE_LABELS[role],
                }))}
              />
              <Button
                type="submit"
                disabled={!canManageMembers || inviting}
                title={
                  !canManageMembers
                    ? 'Only Project Owners and Admins can manage members'
                    : undefined
                }
              >
                <UserPlus size={15} strokeWidth={1.75} />
                <span>{inviting ? 'Adding...' : 'Add member'}</span>
              </Button>
            </form>
          </Card>

          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Name</TableHeaderCell>
                  <TableHeaderCell>Email</TableHeaderCell>
                  <TableHeaderCell>Role</TableHeaderCell>
                  <TableHeaderCell>Joined</TableHeaderCell>
                  <TableHeaderCell className="text-right">Actions</TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {members.map((member) => {
                  const isOwnerRow = member.role === 'PROJECT_OWNER';
                  const canEditRow =
                    canManageMembers &&
                    (!isOwnerRow || project.role === 'PROJECT_OWNER');

                  return (
                    <TableRow key={member.id}>
                      <TableCell className="font-medium text-text">
                        {member.name}
                      </TableCell>
                      <TableCell className="font-mono text-[13px] text-muted">
                        {member.email}
                      </TableCell>
                      <TableCell>
                        {canEditRow ? (
                          <select
                            aria-label={`Role for ${member.name}`}
                            value={member.role}
                            onChange={(e) =>
                              void handleRoleChange(
                                member.id,
                                e.target.value as UserRole,
                              )
                            }
                            className="h-7 rounded-control border border-border bg-surface px-2 text-[13px] text-text"
                          >
                            {assignableRoles.map((role) => (
                              <option key={role} value={role}>
                                {ROLE_LABELS[role]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge className="border border-border bg-bg text-text">
                            {ROLE_LABELS[member.role]}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                        {new Date(member.joinedAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-right">
                        {canEditRow ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleRemoveMember(member.id)}
                            aria-label={`Remove ${member.name}`}
                          >
                            <Trash2 size={14} strokeWidth={1.75} />
                          </Button>
                        ) : (
                          <span className="text-[12px] text-faint">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          </TableContainer>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>General configuration</CardTitle>
              {!canManageProject ? (
                <Badge className="border border-border bg-bg text-muted">
                  Read-only for {ROLE_LABELS[project.role]}
                </Badge>
              ) : null}
            </CardHeader>

            <form
              onSubmit={handleSaveGeneral}
              className="flex max-w-xl flex-col gap-4"
            >
              <Input
                label="Project name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canManageProject || savingGeneral}
                required
              />
              <Input
                label="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!canManageProject || savingGeneral}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Environment"
                  value={environment}
                  onChange={(e) =>
                    setEnvironment(e.target.value as ProjectEnvironment)
                  }
                  disabled={!canManageProject || savingGeneral}
                  options={PROJECT_ENVIRONMENTS.map((env) => ({
                    value: env,
                    label: ENVIRONMENT_LABELS[env],
                  }))}
                />
                <Input
                  label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  disabled={!canManageProject || savingGeneral}
                />
              </div>

              <div>
                <Button
                  type="submit"
                  disabled={!canManageProject || savingGeneral}
                >
                  {savingGeneral ? 'Saving...' : 'Save changes'}
                </Button>
              </div>
            </form>
          </Card>

          <Card className="border-status-open/60">
            <CardHeader>
              <CardTitle className="text-status-open">Danger zone</CardTitle>
            </CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[14px] font-medium text-text">
                  Delete project
                </p>
                <p className="text-[13px] text-muted">
                  Permanently removes this project, its memberships, and audit
                  events. Restricted to Project Owners.
                </p>
              </div>
              <Button
                variant="destructive"
                disabled={!canDeleteProject}
                title={
                  !canDeleteProject
                    ? 'Only a Project Owner can delete a project'
                    : undefined
                }
                onClick={() => setDeleteDialogOpen(true)}
              >
                Delete project
              </Button>
            </div>
          </Card>
        </div>
      )}

      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        title="Delete project?"
        description={`This will permanently delete "${project.name}". This action cannot be undone.`}
      >
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => setDeleteDialogOpen(false)}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => void handleDeleteProject()}
            disabled={deleting}
          >
            {deleting ? 'Deleting...' : 'Confirm delete'}
          </Button>
        </div>
      </Dialog>
    </AppShell>
  );
}
