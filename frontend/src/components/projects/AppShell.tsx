'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  FileBarChart2,
  FlaskConical,
  GitCommitHorizontal,
  LayoutDashboard,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Upload,
} from 'lucide-react';
import {
  hasProjectPermission,
  type ProjectPermission,
  type ProjectSummary,
} from '@flowproof/shared';
import { cn } from '@/lib/cn';
import { TopBar } from './TopBar';

interface NavItem {
  key: string;
  label: string;
  href: (projectId: string) => string;
  icon: typeof LayoutDashboard;
  implemented: boolean;
  requiredPermission?: ProjectPermission;
  phaseNote?: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    key: 'overview',
    label: 'Overview',
    href: (id) => `/projects/${id}`,
    icon: LayoutDashboard,
    implemented: true,
  },
  {
    key: 'upload',
    label: 'Upload',
    href: (id) => `/projects/${id}/upload`,
    icon: Upload,
    implemented: false,
    requiredPermission: 'DATASET_UPLOAD',
    phaseNote: 'Available in Phase 3',
  },
  {
    key: 'analysis',
    label: 'Analysis',
    href: (id) => `/projects/${id}/analysis`,
    icon: Activity,
    implemented: false,
    phaseNote: 'Available in Phase 5',
  },
  {
    key: 'simulations',
    label: 'Simulations',
    href: (id) => `/projects/${id}/simulations`,
    icon: FlaskConical,
    implemented: false,
    requiredPermission: 'SIMULATION_RUN',
    phaseNote: 'Available in Phase 6',
  },
  {
    key: 'transactions',
    label: 'Transactions',
    href: (id) => `/projects/${id}/transactions`,
    icon: GitCommitHorizontal,
    implemented: false,
    phaseNote: 'Available in Phase 7',
  },
  {
    key: 'issues',
    label: 'Issues',
    href: (id) => `/projects/${id}/issues`,
    icon: AlertTriangle,
    implemented: false,
    phaseNote: 'Available in Phase 7',
  },
  {
    key: 'reports',
    label: 'Reports',
    href: (id) => `/projects/${id}/reports`,
    icon: FileBarChart2,
    implemented: false,
    phaseNote: 'Available in Phase 8',
  },
  {
    key: 'settings',
    label: 'Settings',
    href: (id) => `/projects/${id}/settings`,
    icon: Settings,
    implemented: true,
  },
];

export interface AppShellProps {
  project: ProjectSummary;
  projects: ProjectSummary[];
  children: ReactNode;
}

export function AppShell({ project, projects, children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      <TopBar projects={projects} activeProjectId={project.id} />

      <div className="flex flex-1">
        <aside
          aria-label="Project navigation"
          className={cn(
            'flex shrink-0 flex-col border-r border-border bg-surface transition-all duration-150',
            collapsed ? 'w-16' : 'w-[248px]',
          )}
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
            {!collapsed ? (
              <span className="truncate text-[12px] font-medium uppercase tracking-wider text-muted">
                Navigation
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-control p-1 text-muted hover:bg-bg hover:text-text"
            >
              {collapsed ? (
                <PanelLeftOpen size={16} strokeWidth={1.75} />
              ) : (
                <PanelLeftClose size={16} strokeWidth={1.75} />
              )}
            </button>
          </div>

          <nav className="flex flex-1 flex-col gap-1 p-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const targetHref = item.href(project.id);
              const isActive =
                item.key === 'overview'
                  ? pathname === targetHref
                  : pathname.startsWith(targetHref);

              const roleBlocked =
                item.requiredPermission !== undefined &&
                !hasProjectPermission(project.role, item.requiredPermission);

              const disabled = !item.implemented || roleBlocked;
              const disabledReason = roleBlocked
                ? 'Requires Developer role or higher'
                : item.phaseNote;

              if (disabled) {
                return (
                  <div
                    key={item.key}
                    title={disabledReason}
                    aria-disabled="true"
                    className={cn(
                      'flex cursor-not-allowed items-center justify-between rounded-control px-2.5 py-2 text-[14px] text-faint',
                      collapsed && 'justify-center px-0',
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                      {!collapsed ? <span>{item.label}</span> : null}
                    </div>
                    {!collapsed && roleBlocked ? (
                      <Lock size={13} strokeWidth={1.75} aria-hidden="true" />
                    ) : null}
                  </div>
                );
              }

              return (
                <Link
                  key={item.key}
                  href={targetHref}
                  className={cn(
                    'flex items-center justify-between rounded-control px-2.5 py-2 text-[14px] font-medium transition-colors duration-150',
                    isActive
                      ? 'bg-brand-50 text-brand-600'
                      : 'text-muted hover:bg-bg hover:text-text',
                    collapsed && 'justify-center px-0',
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                    {!collapsed ? <span>{item.label}</span> : null}
                  </div>
                  {!collapsed && item.key === 'issues' ? (
                    <span className="rounded-pill bg-bg px-2 py-0.5 font-mono text-[11px] text-muted tabular-nums">
                      {project.openIssuesCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 p-6">
          <div className="mx-auto max-w-[1280px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
