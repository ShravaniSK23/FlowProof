'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  HelpCircle,
} from 'lucide-react';
import type { TimelineEventItem } from '@flowproof/shared';
import type { EvidenceRecordPreview } from '@/components/issues/EvidenceViewerDrawer';
import { Badge, Button, Select, SeverityBadge } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface TransactionTimelineProps {
  projectId: string;
  events: TimelineEventItem[];
  onInspectEvidence: (record: EvidenceRecordPreview) => void;
  compact?: boolean;
}

function formatEventTime(iso: string | null): string {
  if (!iso) return 'Missing';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

function TimelineStateIcon({ state }: { state: TimelineEventItem['state'] }) {
  switch (state) {
    case 'SUCCESS':
      return (
        <CheckCircle2
          size={16}
          strokeWidth={1.75}
          className="text-state-pass"
          aria-hidden="true"
        />
      );
    case 'WARNING':
      return (
        <Clock
          size={16}
          strokeWidth={1.75}
          className="text-state-warning"
          aria-hidden="true"
        />
      );
    case 'ISSUE':
      return (
        <AlertTriangle
          size={16}
          strokeWidth={1.75}
          className="text-state-fail"
          aria-hidden="true"
        />
      );
    case 'MISSING':
      return (
        <HelpCircle
          size={16}
          strokeWidth={1.75}
          className="text-state-neutral"
          aria-hidden="true"
        />
      );
  }
}

export function TransactionTimeline({
  projectId,
  events,
  onInspectEvidence,
  compact = false,
}: TransactionTimelineProps) {
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [onlyProblems, setOnlyProblems] = useState(false);

  const services = useMemo(
    () =>
      Array.from(new Set(events.map((e) => e.serviceName))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [events],
  );

  const visibleEvents = useMemo(
    () =>
      events.filter((ev) => {
        if (serviceFilter !== 'ALL' && ev.serviceName !== serviceFilter) {
          return false;
        }
        if (
          onlyProblems &&
          ev.state === 'SUCCESS' &&
          ev.linkedIssues.length === 0
        ) {
          return false;
        }
        return true;
      }),
    [events, serviceFilter, onlyProblems],
  );

  return (
    <div className="flex flex-col gap-4">
      {!compact ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-56">
            <Select
              aria-label="Filter timeline by service"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              options={[
                { value: 'ALL', label: 'All services' },
                ...services.map((s) => ({ value: s, label: s })),
              ]}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-text">
            <input
              type="checkbox"
              checked={onlyProblems}
              onChange={(e) => setOnlyProblems(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-brand-600"
            />
            <span>Show only problems</span>
          </label>
        </div>
      ) : null}

      {visibleEvents.length === 0 ? (
        <p className="rounded-card border border-dashed border-border bg-surface p-6 text-center text-[13px] text-muted">
          No matching timeline events for the active filter.
        </p>
      ) : (
        <ol
          aria-label="Transaction event timeline"
          className="relative flex flex-col gap-3 pl-5"
        >
          <span
            aria-hidden="true"
            className="absolute bottom-4 left-[9px] top-4 w-px bg-border"
          />

          {visibleEvents.map((ev) => {
            const isMissing = ev.kind === 'MISSING_PLACEHOLDER';
            const isProblem =
              ev.state === 'ISSUE' ||
              ev.state === 'WARNING' ||
              ev.linkedIssues.length > 0;

            return (
              <li key={ev.id} className="relative pl-4">
                <span
                  className={cn(
                    'absolute -left-[19px] top-3.5 flex h-5 w-5 items-center justify-center rounded-full border bg-surface',
                    ev.state === 'ISSUE'
                      ? 'border-state-fail'
                      : ev.state === 'WARNING'
                        ? 'border-state-warning'
                        : ev.state === 'MISSING'
                          ? 'border-dashed border-border'
                          : 'border-state-pass',
                  )}
                >
                  <TimelineStateIcon state={ev.state} />
                </span>

                <div
                  className={cn(
                    'rounded-card border p-3.5 transition-colors duration-150',
                    isMissing
                      ? 'border-dashed border-border bg-bg/60 text-muted'
                      : isProblem
                        ? 'border-status-open/50 bg-surface'
                        : 'border-border bg-surface',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-[12px] text-muted tabular-nums">
                        {formatEventTime(ev.timestamp)}
                      </span>
                      <span className="rounded-control border border-border bg-bg px-2 py-0.5 font-mono text-[12px] font-medium text-text">
                        {ev.serviceName}
                      </span>
                      <span className="text-[14px] font-medium text-text">
                        {isMissing
                          ? ev.placeholderReason ??
                            `Expected: ${ev.serviceName} event, not found`
                          : ev.eventType}
                      </span>
                      {ev.amount !== undefined ? (
                        <span className="font-mono text-[13px] font-medium tabular-nums text-text">
                          {ev.currency ?? ''} {ev.amount.toLocaleString()}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge
                        className={cn(
                          ev.state === 'SUCCESS'
                            ? 'bg-status-resolved-bg text-status-resolved'
                            : ev.state === 'WARNING'
                              ? 'bg-severity-medium-bg text-severity-medium'
                              : ev.state === 'MISSING'
                                ? 'border border-dashed border-border bg-bg text-muted'
                                : 'bg-status-open-bg text-status-open',
                        )}
                      >
                        {ev.status}
                      </Badge>

                      {!isMissing && ev.rawPayload ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            onInspectEvidence({
                              title: `${ev.serviceName} — ${ev.eventType}`,
                              serviceName: ev.serviceName,
                              violatingFields: ev.violatingFields,
                              payload: ev.rawPayload!,
                            })
                          }
                        >
                          <Eye size={13} strokeWidth={1.75} />
                          <span>Evidence</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {ev.linkedIssues.length > 0 ? (
                    <div className="mt-2.5 flex flex-col gap-2 border-t border-border pt-2.5">
                      {ev.linkedIssues.map((issue) => (
                        <div
                          key={issue.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[12px] font-semibold text-text">
                              {issue.issueCode}
                            </span>
                            <SeverityBadge severity={issue.severity} />
                            <span className="text-muted">
                              {issue.description}
                            </span>
                          </div>
                          <Link
                            href={`/projects/${projectId}/issues/${issue.id}`}
                            className="text-[12px] font-semibold text-brand-600 hover:underline"
                          >
                            Open issue
                          </Link>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
