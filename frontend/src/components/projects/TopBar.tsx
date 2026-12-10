'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { LogOut, Search, ShieldCheck } from 'lucide-react';
import type { ProjectSummary } from '@flowproof/shared';
import { Button, ThemeToggle, useToast } from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';

export interface TopBarProps {
  projects?: ProjectSummary[];
  activeProjectId?: string;
}

export function TopBar({ projects, activeProjectId }: TopBarProps) {
  const { user, logout } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();
  const [txnQuery, setTxnQuery] = useState('');

  const handleTxnSearch = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeProjectId || !txnQuery.trim()) return;
    router.push(
      `/projects/${activeProjectId}/transactions?transactionId=${encodeURIComponent(txnQuery.trim())}`,
    );
  };

  const initials = user?.name
    ? user.name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('')
    : 'FP';

  const handleLogout = async () => {
    await logout();
    addToast('info', 'Signed out.');
    router.push('/login');
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-4 lg:px-6">
      <div className="flex items-center gap-4">
        <Link
          href="/dashboard"
          className="flex items-center gap-2 text-text hover:opacity-90"
        >
          <ShieldCheck
            size={20}
            strokeWidth={1.75}
            className="text-brand-600"
            aria-hidden="true"
          />
          <span className="text-[16px] font-semibold tracking-tight">
            FlowProof
          </span>
        </Link>

        {projects && projects.length > 0 && activeProjectId ? (
          <div className="flex items-center gap-2 border-l border-border pl-4">
            <label htmlFor="project-switcher" className="sr-only">
              Switch project
            </label>
            <select
              id="project-switcher"
              value={activeProjectId}
              onChange={(e) => router.push(`/projects/${e.target.value}`)}
              className="h-8 rounded-control border border-border bg-bg px-2.5 text-[13px] font-medium text-text"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-2.5">
        {activeProjectId ? (
          <form
            onSubmit={handleTxnSearch}
            className="hidden items-center gap-1.5 rounded-control border border-border bg-bg px-2.5 py-1 md:flex"
          >
            <Search
              size={14}
              strokeWidth={1.75}
              className="text-muted"
              aria-hidden="true"
            />
            <label htmlFor="global-txn-search" className="sr-only">
              Search transaction ID
            </label>
            <input
              id="global-txn-search"
              type="search"
              placeholder="Search TXN ID..."
              value={txnQuery}
              onChange={(e) => setTxnQuery(e.target.value)}
              className="w-40 bg-transparent font-mono text-[12px] text-text placeholder:text-faint focus:outline-none"
            />
          </form>
        ) : null}

        <ThemeToggle />

        {user ? (
          <div className="flex items-center gap-2 border-l border-border pl-2.5">
            <div
              className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-[12px] font-semibold text-brand-600"
              title={`${user.name} (${user.email})`}
            >
              {initials}
            </div>
            <span className="hidden text-[13px] font-medium text-text sm:inline">
              {user.name}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleLogout()}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={15} strokeWidth={1.75} />
            </Button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
