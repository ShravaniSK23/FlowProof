'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Trash2, UserPlus, Download, ShieldAlert, Sparkles } from 'lucide-react';
import {
  ENVIRONMENT_LABELS,
  hasProjectPermission,
  PROJECT_ENVIRONMENTS,
  ROLE_LABELS,
  USER_ROLES,
  type AuditEventItem,
  type DatasetSummary,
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
  datasetsApi,
  membersApi,
  projectsApi,
} from '@/services/api-client';

type SettingsTab = 'general' | 'members' | 'rules' | 'data' | 'audit';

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
  const [zipRetentionDays, setZipRetentionDays] = useState('7');
  const [recordRetentionDays, setRecordRetentionDays] = useState('90');
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Data & Audit state
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [cleaningRetention, setCleaningRetention] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditTargetFilter, setAuditTargetFilter] = useState('');
  const [loadingAudit, setLoadingAudit] = useState(false);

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
      const [projRes, listRes, membersRes, dsRes] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.list(),
        membersApi.list(projectId),
        datasetsApi.list(projectId),
      ]);
      setProject(projRes.project);
      setProjects(listRes.projects);
      setMembers(membersRes.members);
      setDatasets(dsRes.datasets);
      setName(projRes.project.name);
      setDescription(projRes.project.description ?? '');
      setEnvironment(projRes.project.environment);
      setCurrency(projRes.project.currency);
      setZipRetentionDays(String(projRes.project.zipRetentionDays));
      setRecordRetentionDays(String(projRes.project.recordRetentionDays));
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

  useEffect(() => {
    if (authLoading || !user || tab !== 'audit') return;
    let cancelled = false;
    const loadAudit = async () => {
      setLoadingAudit(true);
      try {
        const res = await projectsApi.audit(projectId, {
          page: auditPage,
          limit: 20,
          action: auditActionFilter.trim() || undefined,
          targetType: auditTargetFilter || undefined,
        });
        if (cancelled) return;
        setAuditEvents(res.items);
        setAuditTotal(res.total);
      } catch {
        if (!cancelled) {
          addToast('error', 'Failed to load audit log.');
        }
      } finally {
        if (!cancelled) setLoadingAudit(false);
      }
    };
    void loadAudit();
    return () => {
      cancelled = true;
    };
  }, [
    authLoading,
    user,
    tab,
    projectId,
    auditPage,
    auditActionFilter,
    auditTargetFilter,
    addToast,
  ]);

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
  const canExportProject = hasProjectPermission(project.role, 'PROJECT_EXPORT');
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
        zipRetentionDays: Number(zipRetentionDays),
        recordRetentionDays: Number(recordRetentionDays),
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

  const handleRunRetentionCleanup = async () => {
    setCleaningRetention(true);
    try {
      const res = await projectsApi.cleanupRetention(project.id);
      const dsRes = await datasetsApi.list(project.id);
      setDatasets(dsRes.datasets);
      addToast(
        'success',
        `Retention cleanup complete: ${res.cleanup.expiredZipDatasetsCount} archive(s) purged, ${res.cleanup.deletedRecordCount} expired record(s) removed.`,
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to execute retention cleanup.',
      );
    } finally {
      setCleaningRetention(false);
    }
  };

  const handleExportProject = async () => {
    setExportingData(true);
    try {
      await projectsApi.exportData(project.id);
      addToast('success', 'Project data export downloaded.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to export project data.',
      );
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteDatasetUploads = async (datasetId: string) => {
    try {
      const res = await datasetsApi.deleteUploads(project.id, datasetId);
      setDatasets((prev) =>
        prev.map((d) => (d.id === datasetId ? res.dataset : d)),
      );
      addToast('info', 'Original uploaded files removed from disk.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to delete uploaded files.',
      );
    }
  };

  const handleDeleteDataset = async (datasetId: string) => {
    try {
      await datasetsApi.remove(project.id, datasetId);
      setDatasets((prev) => prev.filter((d) => d.id !== datasetId));
      addToast('info', 'Dataset deleted.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to delete dataset.',
      );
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

      <div className="mb-5 flex flex-wrap gap-2 border-b border-border pb-2">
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
        <Button
          variant={tab === 'data' ? 'primary' : 'ghost'}
          size="sm"
          onClick={() => setTab('data')}
        >
          Data & retention
        </Button>
        <Button
          variant={tab === 'audit' ? 'primary' : 'ghost'}
          size="sm"
          onClick={() => {
            setAuditPage(1);
            setTab('audit');
          }}
        >
          Audit log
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
      ) : tab === 'general' ? (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>General & retention configuration</CardTitle>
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Uploaded ZIP retention (days, 0 = delete after normalise)"
                  type="number"
                  min={0}
                  max={3650}
                  value={zipRetentionDays}
                  onChange={(e) => setZipRetentionDays(e.target.value)}
                  disabled={!canManageProject || savingGeneral}
                />
                <Input
                  label="Normalised records retention (days)"
                  type="number"
                  min={1}
                  max={3650}
                  value={recordRetentionDays}
                  onChange={(e) => setRecordRetentionDays(e.target.value)}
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
        </div>
      ) : tab === 'data' ? (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Data export & retention</CardTitle>
            </CardHeader>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                <div>
                  <p className="text-[14px] font-medium text-text">
                    Export complete project archive (JSON)
                  </p>
                  <p className="text-[13px] text-muted">
                    Downloads normalised records, integrity rules, runs, issues,
                    investigation notes, and audit history.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  disabled={!canExportProject || exportingData}
                  onClick={() => void handleExportProject()}
                >
                  <Download size={14} strokeWidth={1.75} />
                  <span>{exportingData ? 'Exporting...' : 'Export JSON'}</span>
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] font-medium text-text">
                    Apply retention cleanup now
                  </p>
                  <p className="text-[13px] text-muted">
                    Removes uploaded ZIP/JSON source files older than{' '}
                    {project.zipRetentionDays} day(s) and normalised records
                    older than {project.recordRetentionDays} day(s).
                  </p>
                </div>
                <Button
                  variant="secondary"
                  disabled={!canManageProject || cleaningRetention}
                  onClick={() => void handleRunRetentionCleanup()}
                >
                  <Sparkles size={14} strokeWidth={1.75} />
                  <span>
                    {cleaningRetention ? 'Cleaning...' : 'Run retention cleanup'}
                  </span>
                </Button>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Uploaded datasets ({datasets.length})</CardTitle>
            </CardHeader>
            {datasets.length === 0 ? (
              <p className="text-[13px] text-muted">No datasets uploaded yet.</p>
            ) : (
              <TableContainer>
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Dataset</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Records</TableHeaderCell>
                      <TableHeaderCell>Uploaded</TableHeaderCell>
                      <TableHeaderCell className="text-right">
                        Actions
                      </TableHeaderCell>
                    </tr>
                  </TableHead>
                  <tbody>
                    {datasets.map((ds) => (
                      <TableRow key={ds.id}>
                        <TableCell className="font-medium text-text">
                          {ds.name}
                        </TableCell>
                        <TableCell>
                          <Badge className="border border-border bg-bg text-muted">
                            {ds.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-[12px] tabular-nums text-muted">
                          {ds.recordCount}
                        </TableCell>
                        <TableCell className="font-mono text-[12px] tabular-nums text-muted">
                          {new Date(ds.createdAt).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={!canManageProject}
                              onClick={() => void handleDeleteDatasetUploads(ds.id)}
                            >
                              Delete upload files
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={!canManageProject}
                              onClick={() => void handleDeleteDataset(ds.id)}
                            >
                              Delete dataset
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              </TableContainer>
            )}
          </Card>

          <Card className="border-status-open/60">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-status-open">
                <ShieldAlert size={16} strokeWidth={1.75} />
                <span>Danger zone</span>
              </CardTitle>
            </CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[14px] font-medium text-text">
                  Delete project permanently
                </p>
                <p className="text-[13px] text-muted">
                  Permanently deletes this project from PostgreSQL and removes
                  all files in uploads and reports storage. Restricted to Project
                  Owners.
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
      ) : (
        <div className="flex flex-col gap-4">
          <Card>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Filter by action"
                placeholder="e.g. ISSUE_STATUS_UPDATED"
                value={auditActionFilter}
                onChange={(e) => {
                  setAuditPage(1);
                  setAuditActionFilter(e.target.value);
                }}
              />
              <Select
                label="Filter by target type"
                value={auditTargetFilter}
                onChange={(e) => {
                  setAuditPage(1);
                  setAuditTargetFilter(e.target.value);
                }}
                options={[
                  { value: '', label: 'All targets' },
                  { value: 'PROJECT', label: 'Project' },
                  { value: 'DATASET', label: 'Dataset' },
                  { value: 'ANALYSIS_RUN', label: 'Analysis Run' },
                  { value: 'SIMULATION_RUN', label: 'Simulation Run' },
                  { value: 'ISSUE', label: 'Issue' },
                  { value: 'RULE', label: 'Integrity Rule' },
                  { value: 'MEMBER', label: 'Membership' },
                ]}
              />
            </div>
          </Card>

          {loadingAudit ? (
            <Card>
              <p className="text-[13px] text-muted">Loading audit events...</p>
            </Card>
          ) : auditEvents.length === 0 ? (
            <Card>
              <p className="text-[13px] text-muted">
                No audit events match your filters.
              </p>
            </Card>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell>Timestamp</TableHeaderCell>
                    <TableHeaderCell>Action</TableHeaderCell>
                    <TableHeaderCell>Actor</TableHeaderCell>
                    <TableHeaderCell>Target</TableHeaderCell>
                    <TableHeaderCell>Details</TableHeaderCell>
                  </tr>
                </TableHead>
                <tbody>
                  {auditEvents.map((ev) => (
                    <TableRow key={ev.id}>
                      <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                        {new Date(ev.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell className="font-mono text-[12px] font-semibold text-text">
                        {ev.action}
                      </TableCell>
                      <TableCell className="text-[13px] text-text">
                        {ev.actorName ?? 'System'}
                      </TableCell>
                      <TableCell className="font-mono text-[12px] text-muted">
                        {ev.targetType}
                        {ev.targetId ? `:${ev.targetId.slice(0, 8)}` : ''}
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted">
                        {ev.metadata ? JSON.stringify(ev.metadata) : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            </TableContainer>
          )}

          <div className="flex items-center justify-between text-[13px] text-muted">
            <span>
              Showing {auditEvents.length} of {auditTotal} audit event(s)
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={auditPage <= 1}
                onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={auditPage * 20 >= auditTotal}
                onClick={() => setAuditPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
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
