'use client';

import { useRef, useState, type DragEvent } from 'react';
import { FileArchive, FileJson, UploadCloud, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui';

export interface UploadDropzoneProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  disabled?: boolean;
  zipOnly?: boolean;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadDropzone({
  files,
  onFilesChange,
  disabled = false,
  zipOnly = false,
}: UploadDropzoneProps) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSelected = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const next = Array.from(list);
    onFilesChange(next);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    handleSelected(e.dataTransfer.files);
  };

  const removeAt = (index: number) => {
    onFilesChange(files.filter((_, i) => i !== index));
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'flex flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-8 text-center transition-colors duration-150',
          dragging
            ? 'border-brand-600 bg-brand-50/50'
            : 'border-border bg-surface',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <div className="mb-3 rounded-full bg-bg p-3 text-brand-600">
          <UploadCloud size={22} strokeWidth={1.75} aria-hidden="true" />
        </div>
        <p className="text-[14px] font-medium text-text">
          {zipOnly
            ? 'Drag and drop a complete ZIP dataset snapshot'
            : 'Drag and drop a ZIP archive or JSON dataset files'}
        </p>
        <p className="mt-1 text-[13px] text-muted">
          {zipOnly ? (
            <>
              Supports a single <span className="font-mono">.zip</span> snapshot
              archive (up to 25 MB).
            </>
          ) : (
            <>
              Supports a single <span className="font-mono">.zip</span> bundle (up to
              25 MB) or one or more <span className="font-mono">.json</span> files.
            </>
          )}
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple={!zipOnly}
          accept={
            zipOnly
              ? '.zip,application/zip'
              : '.zip,.json,application/zip,application/json'
          }
          className="sr-only"
          onChange={(e) => handleSelected(e.target.files)}
          disabled={disabled}
          aria-label={zipOnly ? 'Choose ZIP archive' : 'Choose ZIP or JSON files'}
        />
        <Button
          variant="secondary"
          size="sm"
          className="mt-4"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          Browse files
        </Button>
      </div>

      {files.length > 0 ? (
        <ul
          aria-label="Selected files"
          className="divide-y divide-border rounded-card border border-border bg-surface"
        >
          {files.map((file, index) => {
            const isZip = file.name.toLowerCase().endsWith('.zip');
            return (
              <li
                key={`${file.name}-${index}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {isZip ? (
                    <FileArchive
                      size={16}
                      strokeWidth={1.75}
                      className="shrink-0 text-brand-600"
                      aria-hidden="true"
                    />
                  ) : (
                    <FileJson
                      size={16}
                      strokeWidth={1.75}
                      className="shrink-0 text-brand-600"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate font-mono text-text">
                    {file.name}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-mono text-[12px] text-muted tabular-nums">
                    {formatBytes(file.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAt(index)}
                    disabled={disabled}
                    aria-label={`Remove ${file.name}`}
                    className="rounded-control p-1 text-muted hover:bg-bg hover:text-text"
                  >
                    <X size={14} strokeWidth={1.75} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
