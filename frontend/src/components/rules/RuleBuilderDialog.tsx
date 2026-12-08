'use client';

import { useState, type FormEvent } from 'react';
import {
  CANONICAL_FIELDS,
  SEVERITY_LEVELS,
  SEVERITY_META,
  type IntegrityRuleConfig,
  type RuleOperator,
  type SeverityLevel,
} from '@flowproof/shared';
import { Button, Dialog, Input, Select, useToast } from '@/components/ui';
import { ApiClientError, rulesApi } from '@/services/api-client';

export interface RuleBuilderDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  servicesHint?: string[];
  onCreated: (rule: IntegrityRuleConfig) => void;
}

type CustomConditionType = 'REQUIRED' | 'UNIQUE' | 'COMPARE' | 'SEQUENCE_DELAY';

export function RuleBuilderDialog({
  open,
  onClose,
  projectId,
  servicesHint = ['payment', 'order', 'ledger', 'webhook'],
  onCreated,
}: RuleBuilderDialogProps) {
  const { addToast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [conditionType, setConditionType] =
    useState<CustomConditionType>('COMPARE');
  const [severity, setSeverity] = useState<SeverityLevel>('HIGH');
  const [sourceService, setSourceService] = useState(
    servicesHint[0] ?? 'payment',
  );
  const [targetService, setTargetService] = useState(
    servicesHint[1] ?? 'ledger',
  );
  const [sourceField, setSourceField] = useState('amount');
  const [targetField, setTargetField] = useState('amount');
  const [operator, setOperator] = useState<RuleOperator>('EQUALS');
  const [thresholdSeconds, setThresholdSeconds] = useState('300');
  const [expectedBehavior, setExpectedBehavior] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const res = await rulesApi.create(projectId, {
        name: name.trim(),
        description: description.trim() || undefined,
        category:
          conditionType === 'SEQUENCE_DELAY'
            ? 'DELAYED_EVENT'
            : 'CUSTOM_RULE_VIOLATION',
        conditionType,
        enabled: true,
        severity,
        sourceService: sourceService.trim(),
        targetService:
          conditionType === 'COMPARE' ||
          conditionType === 'SEQUENCE_DELAY' ||
          (conditionType === 'REQUIRED' && targetService.trim().length > 0)
            ? targetService.trim()
            : undefined,
        sourceField:
          conditionType === 'COMPARE' ||
          conditionType === 'REQUIRED' ||
          conditionType === 'UNIQUE'
            ? sourceField.trim() || undefined
            : undefined,
        targetField:
          conditionType === 'COMPARE'
            ? targetField.trim() || undefined
            : undefined,
        operator,
        thresholdSeconds:
          conditionType === 'SEQUENCE_DELAY'
            ? Number.parseInt(thresholdSeconds, 10) || 300
            : undefined,
        expectedBehavior: expectedBehavior.trim() || undefined,
      });

      addToast('success', `Rule "${res.rule.name}" added.`);
      onCreated(res.rule);
      setName('');
      setDescription('');
      setExpectedBehavior('');
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.details?.[0]?.message ?? err.message
          : 'Failed to create rule.',
      );
    } finally {
      setSaving(false);
    }
  };

  const fieldOptions = CANONICAL_FIELDS.map((f) => ({ value: f, label: f }));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create integrity rule"
      description="Configure a deterministic rule without writing code."
      className="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        {error ? (
          <div
            role="alert"
            className="rounded-control border border-status-open bg-status-open-bg px-3 py-2 text-[13px] text-status-open"
          >
            {error}
          </div>
        ) : null}

        <Input
          label="Rule name"
          placeholder="Payment-Ledger Currency Verification"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Condition type"
            value={conditionType}
            onChange={(e) =>
              setConditionType(e.target.value as CustomConditionType)
            }
            options={[
              { value: 'COMPARE', label: 'Field comparison across services' },
              { value: 'REQUIRED', label: 'Required record or field' },
              { value: 'UNIQUE', label: 'Unique record / identifier' },
              { value: 'SEQUENCE_DELAY', label: 'Sequence & delay threshold' },
            ]}
          />
          <Select
            label="Severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
            options={SEVERITY_LEVELS.map((s) => ({
              value: s,
              label: SEVERITY_META[s].label,
            }))}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Source service"
            placeholder="payment"
            value={sourceService}
            onChange={(e) => setSourceService(e.target.value)}
            required
          />
          <Input
            label={
              conditionType === 'UNIQUE'
                ? 'Target service (unused)'
                : 'Target service'
            }
            placeholder="ledger"
            value={targetService}
            onChange={(e) => setTargetService(e.target.value)}
            disabled={conditionType === 'UNIQUE'}
          />
        </div>

        {conditionType === 'COMPARE' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              label="Source field"
              value={sourceField}
              onChange={(e) => setSourceField(e.target.value)}
              options={fieldOptions}
            />
            <Select
              label="Operator"
              value={operator}
              onChange={(e) => setOperator(e.target.value as RuleOperator)}
              options={[
                { value: 'EQUALS', label: 'Equals (=)' },
                { value: 'NOT_EQUALS', label: 'Not equals (!=)' },
                { value: 'GREATER_THAN', label: 'Greater than (>)' },
                { value: 'LESS_THAN', label: 'Less than (<)' },
              ]}
            />
            <Select
              label="Target field"
              value={targetField}
              onChange={(e) => setTargetField(e.target.value)}
              options={fieldOptions}
            />
          </div>
        ) : null}

        {conditionType === 'REQUIRED' || conditionType === 'UNIQUE' ? (
          <Input
            label="Checked field (optional)"
            placeholder="event_id"
            value={sourceField}
            onChange={(e) => setSourceField(e.target.value)}
            helperText="Leave blank to enforce presence/uniqueness of the service record itself."
          />
        ) : null}

        {conditionType === 'SEQUENCE_DELAY' ? (
          <Input
            label="Max delay threshold (seconds)"
            type="number"
            min={1}
            max={86400}
            value={thresholdSeconds}
            onChange={(e) => setThresholdSeconds(e.target.value)}
            required
          />
        ) : null}

        <Input
          label="Expected behaviour (optional)"
          placeholder="Every payment must match the ledger currency."
          value={expectedBehavior}
          onChange={(e) => setExpectedBehavior(e.target.value)}
        />

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Create rule'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
