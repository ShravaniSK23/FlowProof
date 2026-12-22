'use client';

import type { ProjectVersionSummary } from '@flowproof/shared';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Input,
  Select,
} from '@/components/ui';
import { UploadDropzone } from '@/components/upload/UploadDropzone';
import { cn } from '@/lib/cn';

export interface UnifiedUploadFormProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  uploading: boolean;
  allowUnmappedFields: boolean;
  onAllowUnmappedFieldsChange: (value: boolean) => void;
  versions: ProjectVersionSummary[];
  versionNumber: string;
  onVersionNumberChange: (value: string) => void;
  releaseTitle: string;
  onReleaseTitleChange: (value: string) => void;
  releaseTag: string;
  onReleaseTagChange: (value: string) => void;
  commitSha: string;
  onCommitShaChange: (value: string) => void;
  parentVersionId: string;
  onParentVersionIdChange: (value: string) => void;
  releaseNotes: string;
  onReleaseNotesChange: (value: string) => void;
  onSubmit: () => void;
}

export function UnifiedUploadForm({
  files,
  onFilesChange,
  uploading,
  allowUnmappedFields,
  onAllowUnmappedFieldsChange,
  versions,
  versionNumber,
  onVersionNumberChange,
  releaseTitle,
  onReleaseTitleChange,
  releaseTag,
  onReleaseTagChange,
  commitSha,
  onCommitShaChange,
  parentVersionId,
  onParentVersionIdChange,
  releaseNotes,
  onReleaseNotesChange,
  onSubmit,
}: UnifiedUploadFormProps) {
  const isInitialVersion = versions.length === 0;
  const submitDisabled =
    files.length === 0 || uploading || !versionNumber.trim();

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Step 1 &amp; 2 — Upload &amp; validate snapshot</CardTitle>
          <p className="mt-0.5 text-[13px] text-muted">
            Every ZIP upload creates an immutable version snapshot for
            independent validation, analysis, and regression tracking.
          </p>
        </div>

        <Badge className="border border-border bg-bg font-mono text-muted">
          {isInitialVersion
            ? 'Initial version'
            : `${versions.length} prior version${versions.length === 1 ? '' : 's'}`}
        </Badge>
      </CardHeader>

      <div className="flex flex-col gap-4">
        <UploadDropzone
          files={files}
          onFilesChange={onFilesChange}
          disabled={uploading}
          zipOnly
        />

        <div className="flex flex-col gap-3 rounded-control border border-border bg-bg/60 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Semantic version *"
              placeholder="e.g. 1.0.0 or 1.2.0-rc.1"
              value={versionNumber}
              onChange={(e) => onVersionNumberChange(e.target.value)}
              disabled={uploading}
            />
            <Input
              label="Release title"
              placeholder={
                isInitialVersion
                  ? 'e.g. Initial baseline snapshot'
                  : 'e.g. Ledger rounding hotfix'
              }
              value={releaseTitle}
              onChange={(e) => onReleaseTitleChange(e.target.value)}
              disabled={uploading}
            />
            <Input
              label="Release tag (optional)"
              placeholder="e.g. stable, hotfix, rc"
              value={releaseTag}
              onChange={(e) => onReleaseTagChange(e.target.value)}
              disabled={uploading}
            />
            <Input
              label="Commit / build ref"
              placeholder="Optional SHA or build ID"
              value={commitSha}
              onChange={(e) => onCommitShaChange(e.target.value)}
              disabled={uploading}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {versions.length > 0 ? (
              <Select
                label="Parent version"
                value={parentVersionId}
                onChange={(e) => onParentVersionIdChange(e.target.value)}
                disabled={uploading}
                options={[
                  { value: '', label: 'None (standalone baseline)' },
                  ...versions.map((v) => ({
                    value: v.id,
                    label: `v${v.versionNumber}${v.releaseTitle ? ` — ${v.releaseTitle}` : ''}`,
                  })),
                ]}
              />
            ) : null}

            <div
              className={cn(
                'flex flex-col gap-1',
                versions.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3',
              )}
            >
              <label
                htmlFor="version-release-notes"
                className="text-[13px] font-medium leading-5 text-text"
              >
                Release notes
              </label>
              <textarea
                id="version-release-notes"
                rows={2}
                placeholder="Describe service changes, bug fixes, or dataset scope in this snapshot..."
                value={releaseNotes}
                onChange={(e) => onReleaseNotesChange(e.target.value)}
                disabled={uploading}
                className="w-full rounded-control border border-border bg-surface px-3 py-2 text-[14px] text-text placeholder:text-faint focus:border-brand-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-text">
            <input
              type="checkbox"
              checked={allowUnmappedFields}
              onChange={(e) => onAllowUnmappedFieldsChange(e.target.checked)}
              disabled={uploading}
              className="h-4 w-4 rounded border-border accent-brand-600"
            />
            <span>
              Custom field names (defer required field checks to Step 3 mapping)
            </span>
          </label>

          <Button disabled={submitDisabled} onClick={onSubmit}>
            {uploading
              ? 'Validating & storing snapshot...'
              : 'Upload & validate version'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
