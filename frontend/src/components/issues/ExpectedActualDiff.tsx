import type { ExpectedActualDiff as ExpectedActualDiffData } from '@flowproof/shared';
import { Badge, Card, CardHeader, CardTitle } from '@/components/ui';

export function ExpectedActualDiff({ diff }: { diff: ExpectedActualDiffData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Expected vs actual behaviour</CardTitle>
        {diff.differingFields.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {diff.differingFields.map((field) => (
              <Badge
                key={field}
                className="border border-border bg-bg font-mono text-[11px] text-muted"
              >
                {field}
              </Badge>
            ))}
          </div>
        ) : null}
      </CardHeader>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-control border border-status-resolved/40 bg-status-resolved-bg/40 p-3.5">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-status-resolved">
            Expected
          </p>
          <p className="text-[13px] leading-5 text-text">{diff.expected}</p>
        </div>

        <div className="rounded-control border border-status-open/40 bg-status-open-bg/40 p-3.5">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-status-open">
            Actual
          </p>
          <p className="text-[13px] leading-5 text-text">{diff.actual}</p>
        </div>
      </div>
    </Card>
  );
}
