import type {
  IntegrityRuleConfig,
  IssueCategory,
  NormalisedTransactionRecord,
  ServiceRoleMappings,
  SeverityLevel,
} from '@flowproof/shared';
import { correlateTransactions } from '../correlation/correlation-engine';
import type { EvidenceSnapshotDraft } from '../evidence/evidence-builder';
import { evaluateRulesAcrossGroups } from './rule-evaluator';
import { calculateSeverity } from './severity-calculator';

export interface AnalyzeIntegrityInput {
  projectId: string;
  datasetId: string;
  records: NormalisedTransactionRecord[];
  rules: IntegrityRuleConfig[];
  serviceMappings?: ServiceRoleMappings;
}

export interface DetectedIssueResult {
  ruleId: string | null;
  ruleKey: string;
  fingerprint: string;
  transactionId: string;
  affectedServices: string[];
  category: IssueCategory;
  severity: SeverityLevel;
  severityRationale: string;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  evidence: EvidenceSnapshotDraft[];
}

export interface IntegrityAnalysisResult {
  projectId: string;
  datasetId: string;
  totalRecords: number;
  totalTransactions: number;
  checksPerformed: number;
  checksPassed: number;
  checksFailed: number;
  inconclusiveChecks: number;
  issuesFound: number;
  issues: DetectedIssueResult[];
  ruleSnapshot: Array<{
    id: string;
    ruleKey: string;
    name: string;
    version: number;
    severity: SeverityLevel;
    conditionType: IntegrityRuleConfig['conditionType'];
    category: IssueCategory;
    sourceService: string | null;
    targetService: string | null;
    sourceField: string | null;
    targetField: string | null;
    operator: IntegrityRuleConfig['operator'];
    thresholdSeconds: number | null;
    expectedBehavior: string | null;
  }>;
}

export const integrityEngine = {
  analyze(input: AnalyzeIntegrityInput): IntegrityAnalysisResult {
    const correlation = correlateTransactions(input.records);
    const evaluation = evaluateRulesAcrossGroups(
      correlation.groups,
      input.rules,
      input.serviceMappings,
    );

    const ruleByKey = new Map(input.rules.map((r) => [r.ruleKey, r]));

    const issues: DetectedIssueResult[] = evaluation.violations.map(
      (violation) => {
        const rule = ruleByKey.get(violation.ruleKey);
        const sev = rule
          ? calculateSeverity(rule)
          : { severity: 'HIGH' as SeverityLevel, rationale: 'Default severity.' };

        return {
          ...violation,
          severity: sev.severity,
          severityRationale: sev.rationale,
        };
      },
    );

    const ruleSnapshot = [...input.rules]
      .filter((r) => r.enabled)
      .sort((a, b) => a.ruleKey.localeCompare(b.ruleKey))
      .map((r) => ({
        id: r.id,
        ruleKey: r.ruleKey,
        name: r.name,
        version: r.version,
        severity: r.severity,
        conditionType: r.conditionType,
        category: r.category,
        sourceService: r.sourceService,
        targetService: r.targetService,
        sourceField: r.sourceField,
        targetField: r.targetField,
        operator: r.operator,
        thresholdSeconds: r.thresholdSeconds,
        expectedBehavior: r.expectedBehavior,
      }));

    return {
      projectId: input.projectId,
      datasetId: input.datasetId,
      totalRecords: input.records.length,
      totalTransactions: correlation.totalTransactions,
      checksPerformed: evaluation.checksPerformed,
      checksPassed: evaluation.checksPassed,
      checksFailed: evaluation.checksFailed,
      inconclusiveChecks: evaluation.inconclusiveChecks,
      issuesFound: issues.length,
      issues,
      ruleSnapshot,
    };
  },
};
