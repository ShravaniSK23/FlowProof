'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { Badge, Button, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface EvidenceRecordPreview {
  title: string;
  serviceName: string;
  violatingFields: string[];
  payload: Record<string, unknown>;
}

export interface EvidenceViewerDrawerProps {
  record: EvidenceRecordPreview | null;
  onClose: () => void;
}

export function EvidenceViewerDrawer({
  record,
  onClose,
}: EvidenceViewerDrawerProps) {
  const { addToast } = useToast();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!record) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [record, onClose]);

  if (!record) return null;

  const formattedJson = JSON.stringify(record.payload, null, 2);
  const lines = formattedJson.split('\n');
  const violatingSet = new Set(record.violatingFields);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      addToast('success', 'Evidence JSON copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      addToast('error', 'Failed to copy to clipboard.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Evidence viewer"
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col border-l border-border bg-surface-raised shadow-floating"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wider text-muted">
              Supporting record evidence
            </p>
            <h2 className="mt-0.5 text-[16px] font-semibold text-text">
              {record.title}
            </h2>
            <p className="mt-0.5 font-mono text-[12px] text-muted">
              Service: {record.serviceName}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void handleCopy()}>
              {copied ? (
                <Check size={14} strokeWidth={1.75} />
              ) : (
                <Copy size={14} strokeWidth={1.75} />
              )}
              <span>{copied ? 'Copied' : 'Copy JSON'}</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close evidence viewer"
              className="rounded-control p-1 text-muted hover:bg-bg hover:text-text"
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {record.violatingFields.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-bg px-5 py-2.5 text-[12px]">
            <span className="font-medium text-muted">Flagged fields:</span>
            {record.violatingFields.map((field) => (
              <Badge
                key={field}
                className="bg-severity-high-bg font-mono text-severity-high"
              >
                {field}
              </Badge>
            ))}
          </div>
        ) : null}

        <div className="flex-1 overflow-auto p-5">
          <pre className="rounded-card border border-border bg-bg p-3 font-mono text-[12px] leading-5 text-text">
            {lines.map((line, idx) => {
              const isHighlighted = Array.from(violatingSet).some((field) =>
                line.includes(`"${field}":`),
              );
              return (
                <div
                  key={idx}
                  className={cn(
                    'px-2',
                    isHighlighted &&
                      'rounded bg-severity-medium-bg/70 font-semibold text-severity-high',
                  )}
                >
                  {line}
                </div>
              );
            })}
          </pre>
        </div>
      </div>
    </div>
  );
}
