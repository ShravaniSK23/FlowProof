'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  hasProjectPermission,
  SEVERITY_LEVELS,
  SEVERITY_META,
  type IntegrityRuleConfig,
  type SeverityLevel,
  type UserRole,
} from '@flowproof/shared';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  SeverityBadge,
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { ApiClientError, rulesApi } from '@/services/api-client';
import { RuleBuilderDialog } from './RuleBuilderDialog';

export interface RulesManagerProps {
  projectId: string;
  role: UserRole;
  selectableForRun?: boolean;
  selectedRuleIds?: string[];
  onSelectedRuleIdsChange?: (ids: string[]) => void;
  servicesHint?: string[];
}

export function RulesManager({
  projectId,
  role,
  selectableForRun = false,
  selectedRuleIds,
  onSelectedRuleIdsChange,
  servicesHint,
}: RulesManagerProps) {
  const { addToast } = useToast();
  const [rules, setRules] = useState<IntegrityRuleConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [builderOpen, setBuilderOpen] = useState(false);

  const canManageRules = hasProjectPermission(role, 'RULES_MANAGE');

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await rulesApi.list(projectId);
      setRules(res.rules);
      if (selectableForRun && onSelectedRuleIdsChange && !selectedRuleIds) {
        onSelectedRuleIdsChange(
          res.rules.filter((r) => r.enabled).map((r) => r.id),
        );
      }
    } catch {
      addToast('error', 'Failed to load integrity rules.');
    } finally {
      setLoading(false);
    }
  }, [projectId, addToast, selectableForRun, onSelectedRuleIdsChange, selectedRuleIds]);

  useEffect(() => {
    void loadRules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const handleToggleRule = async (rule: IntegrityRuleConfig) => {
    if (!canManageRules) return;
    try {
      const res = await rulesApi.update(projectId, rule.id, {
        enabled: !rule.enabled,
      });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? res.rule : r)));
      addToast(
        'info',
        `Rule "${res.rule.name}" ${res.rule.enabled ? 'enabled' : 'disabled'}.`,
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to update rule.',
      );
    }
  };

  const handleSeverityChange = async (
    rule: IntegrityRuleConfig,
    severity: SeverityLevel,
  ) => {
    if (!canManageRules) return;
    try {
      const res = await rulesApi.update(projectId, rule.id, { severity });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? res.rule : r)));
      addToast('success', 'Rule severity updated.');
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update severity.',
      );
    }
  };

  const handleDeleteRule = async (rule: IntegrityRuleConfig) => {
    try {
      await rulesApi.remove(projectId, rule.id);
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
      addToast('info', `Deleted custom rule "${rule.name}".`);
    } catch (err) {
      addToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to delete rule.',
      );
    }
  };

  const toggleRunSelection = (ruleId: string) => {
    if (!onSelectedRuleIdsChange || !selectedRuleIds) return;
    if (selectedRuleIds.includes(ruleId)) {
      onSelectedRuleIdsChange(selectedRuleIds.filter((id) => id !== ruleId));
    } else {
      onSelectedRuleIdsChange([...selectedRuleIds, ruleId]);
    }
  };

  if (loading) {
    return (
      <Card>
        <p className="text-[13px] text-muted">Loading integrity rules...</p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Integrity rules ({rules.length})</CardTitle>
            <p className="mt-0.5 text-[13px] text-muted">
              Predefined and custom deterministic rules evaluated against
              correlated transactions.
            </p>
          </div>
          <Button
            size="sm"
            disabled={!canManageRules}
            title={
              !canManageRules
                ? 'Requires Admin or Project Owner role to configure rules'
                : undefined
            }
            onClick={() => setBuilderOpen(true)}
          >
            <Plus size={14} strokeWidth={1.75} />
            <span>New rule</span>
          </Button>
        </CardHeader>

        <TableContainer>
          <Table>
            <TableHead>
              <tr>
                {selectableForRun ? (
                  <TableHeaderCell className="w-10">Run</TableHeaderCell>
                ) : null}
                <TableHeaderCell>Rule</TableHeaderCell>
                <TableHeaderCell>Scope</TableHeaderCell>
                <TableHeaderCell>Severity</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell className="text-right">Actions</TableHeaderCell>
              </tr>
            </TableHead>
            <tbody>
              {rules.map((rule) => {
                const isSelected = selectedRuleIds?.includes(rule.id) ?? rule.enabled;
                return (
                  <TableRow key={rule.id}>
                    {selectableForRun ? (
                      <TableCell>
                        <input
                          type="checkbox"
                          checked={isSelected && rule.enabled}
                          disabled={!rule.enabled}
                          onChange={() => toggleRunSelection(rule.id)}
                          aria-label={`Include ${rule.name} in run`}
                          className="h-4 w-4 rounded border-border accent-brand-600"
                        />
                      </TableCell>
                    ) : null}
                    <TableCell>
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-text">
                            {rule.name}
                          </span>
                          <Badge className="border border-border bg-bg text-[11px] text-muted">
                            {rule.isPredefined ? 'Predefined' : 'Custom'}
                          </Badge>
                        </div>
                        {rule.description ? (
                          <span className="text-[12px] text-muted">
                            {rule.description}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-[12px] text-muted">
                      {[rule.sourceService, rule.targetService]
                        .filter(Boolean)
                        .join(' → ') || '—'}
                      {rule.thresholdSeconds
                        ? ` (${rule.thresholdSeconds}s)`
                        : ''}
                    </TableCell>
                    <TableCell>
                      {canManageRules ? (
                        <select
                          aria-label={`Severity for ${rule.name}`}
                          value={rule.severity}
                          onChange={(e) =>
                            void handleSeverityChange(
                              rule,
                              e.target.value as SeverityLevel,
                            )
                          }
                          className="h-7 rounded-control border border-border bg-surface px-2 text-[12px] text-text"
                        >
                          {SEVERITY_LEVELS.map((sev) => (
                            <option key={sev} value={sev}>
                              {SEVERITY_META[sev].label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <SeverityBadge severity={rule.severity} />
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant={rule.enabled ? 'secondary' : 'ghost'}
                        size="sm"
                        disabled={!canManageRules}
                        onClick={() => void handleToggleRule(rule)}
                      >
                        {rule.enabled ? 'Enabled' : 'Disabled'}
                      </Button>
                    </TableCell>
                    <TableCell className="text-right">
                      {!rule.isPredefined && canManageRules ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleDeleteRule(rule)}
                          aria-label={`Delete ${rule.name}`}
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
      </Card>

      <RuleBuilderDialog
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        projectId={projectId}
        servicesHint={servicesHint}
        onCreated={(created) => {
          setRules((prev) => [...prev, created]);
          if (selectableForRun && onSelectedRuleIdsChange && selectedRuleIds) {
            onSelectedRuleIdsChange([...selectedRuleIds, created.id]);
          }
        }}
      />
    </div>
  );
}
