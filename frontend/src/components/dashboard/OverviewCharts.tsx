'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CHART_CATEGORICAL_PALETTE,
  type IssueCategory,
  type SeverityLevel,
} from '@flowproof/shared';
import { Card, CardHeader, CardTitle } from '@/components/ui';

const SEVERITY_COLORS: Record<SeverityLevel, string> = {
  CRITICAL: '#9B1C1C',
  HIGH: '#C2410C',
  MEDIUM: '#A16207',
  LOW: '#1D4ED8',
};

export interface OverviewChartsProps {
  issuesBySeverity: Array<{
    severity: SeverityLevel;
    label: string;
    count: number;
  }>;
  issuesByCategory: Array<{
    category: IssueCategory;
    label: string;
    count: number;
  }>;
}

export function OverviewCharts({
  issuesBySeverity,
  issuesByCategory,
}: OverviewChartsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Issues by severity</CardTitle>
        </CardHeader>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={issuesBySeverity}
              margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                axisLine={{ stroke: 'var(--border)' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--surface-raised)',
                  borderColor: 'var(--border)',
                  borderRadius: 8,
                  color: 'var(--text)',
                  fontSize: 13,
                }}
              />
              <Bar dataKey="count" name="Open issues" radius={[4, 4, 0, 0]}>
                {issuesBySeverity.map((entry) => (
                  <Cell
                    key={entry.severity}
                    fill={SEVERITY_COLORS[entry.severity]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Issues by category</CardTitle>
        </CardHeader>
        {issuesByCategory.length === 0 ? (
          <div className="flex h-60 items-center justify-center text-[13px] text-muted">
            No open issues across categories.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={issuesByCategory}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--surface-raised)',
                    borderColor: 'var(--border)',
                    borderRadius: 8,
                    color: 'var(--text)',
                    fontSize: 13,
                  }}
                />
                <Bar dataKey="count" name="Open issues" radius={[4, 4, 0, 0]}>
                  {issuesByCategory.map((entry, idx) => (
                    <Cell
                      key={entry.category}
                      fill={
                        CHART_CATEGORICAL_PALETTE[
                          idx % CHART_CATEGORICAL_PALETTE.length
                        ]
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
