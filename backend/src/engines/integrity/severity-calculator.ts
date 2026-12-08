import type { IntegrityRuleConfig, SeverityLevel } from '@flowproof/shared';

export interface SeverityResult {
  severity: SeverityLevel;
  rationale: string;
}

export function calculateSeverity(
  rule: Pick<IntegrityRuleConfig, 'name' | 'severity' | 'category'>,
): SeverityResult {
  return {
    severity: rule.severity,
    rationale: `Assigned ${rule.severity} severity from rule "${rule.name}" (${rule.category}).`,
  };
}
