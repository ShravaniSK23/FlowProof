'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Database, RefreshCw, ShieldCheck } from 'lucide-react';
import type { HealthCheckResponse } from '@flowproof/shared';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  SeverityBadge,
  StatusBadge,
  ThemeToggle,
  useToast,
} from '@/components/ui';
import { ApiClientError, getHealth } from '@/services/api-client';

export default function HomePage() {
  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { addToast } = useToast();

  const checkBackend = async (notify = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getHealth();
      setHealth(res);
      if (notify) {
        addToast('success', 'Backend health check succeeded.');
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Backend API is unreachable.';
      setError(msg);
      if (notify) {
        addToast('error', msg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void checkBackend(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="flex h-14 items-center justify-between border-b border-border bg-surface px-6">
        <div className="flex items-center gap-2.5">
          <ShieldCheck
            size={20}
            strokeWidth={1.75}
            className="text-brand-600"
            aria-hidden="true"
          />
          <span className="text-[16px] font-semibold tracking-tight">
            FlowProof
          </span>
          <span className="rounded-pill border border-border bg-bg px-2 py-0.5 font-mono text-[12px] text-muted">
            Phase 1 Foundation
          </span>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex max-w-[1280px] flex-col gap-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-semibold leading-8">
              Platform foundation ready
            </h1>
            <p className="mt-1 text-[14px] text-muted">
              Monorepo workspace, design tokens, self-hosted fonts, and backend
              health plumbing are active.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => void checkBackend(true)}
            disabled={loading}
          >
            <RefreshCw size={15} strokeWidth={1.75} />
            <span>Check backend</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Backend &amp; database connectivity</CardTitle>
              <Database size={16} strokeWidth={1.75} className="text-muted" />
            </CardHeader>
            {loading ? (
              <p className="text-[13px] text-muted">Checking /api/health...</p>
            ) : error ? (
              <p role="alert" className="text-[13px] text-status-open">
                {error}
              </p>
            ) : health ? (
              <div className="flex flex-col gap-2 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="text-muted">API status</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-state-pass">
                    <CheckCircle2 size={14} strokeWidth={1.75} />
                    {health.status}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">PostgreSQL</span>
                  <span className="font-mono text-[13px]">
                    {health.database}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Timestamp</span>
                  <span className="font-mono text-[13px] tabular-nums text-muted">
                    {health.timestamp}
                  </span>
                </div>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Design system primitives</CardTitle>
            </CardHeader>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity="CRITICAL" />
                <SeverityBadge severity="HIGH" />
                <SeverityBadge severity="MEDIUM" />
                <SeverityBadge severity="LOW" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status="OPEN" />
                <StatusBadge status="UNDER_INVESTIGATION" />
                <StatusBadge status="RESOLVED" />
                <StatusBadge status="REOPENED" />
              </div>
            </div>
          </Card>
        </div>

        <EmptyState
          icon={<ShieldCheck size={22} strokeWidth={1.75} />}
          title="Authentication and projects start in Phase 2"
          description="Base UI components, light/dark themes, and shared validation schemas are initialised."
        />
      </main>
    </div>
  );
}
