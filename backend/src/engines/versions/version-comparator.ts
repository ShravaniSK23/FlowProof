import type {
  AnalysisRunSummary,
  DetectedIssueSummary,
  IntegrityRuleConfig,
  IssueCategory,
  NormalisedTransactionRecord,
  ProjectVersionSummary,
  RuleConditionType,
  RuleOperator,
  ServiceRoleMappings,
  SeverityLevel,
  VersionChangedIssueItem,
  VersionComparisonIssueItem,
  VersionComparisonResponse,
  VersionIssueAttributeChange,
  VersionNewlyDetectedIssueItem,
  VersionPersistentIssueItem,
  VersionResolvedIssueItem,
  VersionRuleDiffItem,
  VersionUnverifiedMissingIssueItem,
} from '@flowproof/shared';
import {
  correlateTransactions,
  type CorrelatedTransactionGroup,
} from '../correlation/correlation-engine';
import { PREDEFINED_RULES } from '../integrity/predefined-rules';
import { evaluateSingleRuleForGroup } from '../integrity/rule-evaluator';

export interface RuleSnapshotEntry {
  id?: string;
  ruleKey: string;
  name?: string;
  version?: number;
  severity?: SeverityLevel;
  conditionType?: RuleConditionType;
  category?: IssueCategory;
  sourceService?: string | null;
  targetService?: string | null;
  sourceField?: string | null;
  targetField?: string | null;
  operator?: RuleOperator | null;
  thresholdSeconds?: number | null;
  expectedBehavior?: string | null;
}

export interface CompareVersionSnapshotsInput {
  projectId: string;
  baseVersion: ProjectVersionSummary;
  targetVersion: ProjectVersionSummary;
  baseRun: AnalysisRunSummary;
  targetRun: AnalysisRunSummary;
  baseRuleSnapshot: unknown;
  targetRuleSnapshot: unknown;
  baseIssues: DetectedIssueSummary[];
  targetIssues: DetectedIssueSummary[];
  baseRecords: NormalisedTransactionRecord[];
  targetRecords: NormalisedTransactionRecord[];
  fallbackProjectRules?: IntegrityRuleConfig[];
  projectServiceMappings?: ServiceRoleMappings;
}

function parseRuleSnapshot(raw: unknown): Map<string, RuleSnapshotEntry> {
  const map = new Map<string, RuleSnapshotEntry>();
  if (!Array.isArray(raw)) return map;

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.ruleKey !== 'string' || !obj.ruleKey.trim()) continue;
    map.set(obj.ruleKey, {
      id: typeof obj.id === 'string' ? obj.id : undefined,
      ruleKey: obj.ruleKey,
      name: typeof obj.name === 'string' ? obj.name : obj.ruleKey,
      version: typeof obj.version === 'number' ? obj.version : 1,
      severity:
        typeof obj.severity === 'string'
          ? (obj.severity as SeverityLevel)
          : 'HIGH',
      conditionType:
        typeof obj.conditionType === 'string'
          ? (obj.conditionType as RuleConditionType)
          : undefined,
      category:
        typeof obj.category === 'string'
          ? (obj.category as IssueCategory)
          : undefined,
      sourceService:
        typeof obj.sourceService === 'string' ? obj.sourceService : null,
      targetService:
        typeof obj.targetService === 'string' ? obj.targetService : null,
      sourceField: typeof obj.sourceField === 'string' ? obj.sourceField : null,
      targetField: typeof obj.targetField === 'string' ? obj.targetField : null,
      operator:
        typeof obj.operator === 'string'
          ? (obj.operator as RuleOperator)
          : null,
      thresholdSeconds:
        typeof obj.thresholdSeconds === 'number' ? obj.thresholdSeconds : null,
      expectedBehavior:
        typeof obj.expectedBehavior === 'string' ? obj.expectedBehavior : null,
    });
  }

  return map;
}

export function buildLogicalIssueKey(issue: {
  ruleKey: string;
  transactionId: string;
  category: string;
}): string {
  return `${issue.ruleKey}::${issue.transactionId}::${issue.category}`;
}

export function buildSecondaryLogicalKey(issue: {
  ruleKey: string;
  transactionId: string;
}): string {
  return `${issue.ruleKey}::${issue.transactionId}`;
}

function toComparisonIssueItem(
  issue: DetectedIssueSummary,
): VersionComparisonIssueItem {
  const logicalKey = buildLogicalIssueKey(issue);
  return {
    logicalKey,
    fingerprint: logicalKey,
    issueId: issue.id,
    issueCode: issue.issueCode,
    ruleId: issue.ruleId,
    ruleKey: issue.ruleKey,
    category: issue.category,
    severity: issue.severity,
    status: issue.status,
    transactionId: issue.transactionId,
    affectedServices: [...issue.affectedServices].sort((a, b) =>
      a.localeCompare(b),
    ),
    title: issue.title,
    description: issue.description,
    expectedBehavior: issue.expectedBehavior,
    actualBehavior: issue.actualBehavior,
    evidenceCount: issue.evidence?.length ?? 0,
    detectedAt: issue.detectedAt,
  };
}

function diffIssueItems(
  base: VersionComparisonIssueItem,
  target: VersionComparisonIssueItem,
): VersionIssueAttributeChange[] {
  const changes: VersionIssueAttributeChange[] = [];

  if (base.severity !== target.severity) {
    changes.push({
      field: 'severity',
      label: 'Severity',
      before: base.severity,
      after: target.severity,
    });
  }

  if (base.category !== target.category) {
    changes.push({
      field: 'category',
      label: 'Category',
      before: base.category,
      after: target.category,
    });
  }

  if (base.title !== target.title) {
    changes.push({
      field: 'title',
      label: 'Title',
      before: base.title,
      after: target.title,
    });
  }

  if (base.description !== target.description) {
    changes.push({
      field: 'description',
      label: 'Description',
      before: base.description,
      after: target.description,
    });
  }

  if (base.expectedBehavior !== target.expectedBehavior) {
    changes.push({
      field: 'expectedBehavior',
      label: 'Expected behaviour',
      before: base.expectedBehavior,
      after: target.expectedBehavior,
    });
  }

  if (base.actualBehavior !== target.actualBehavior) {
    changes.push({
      field: 'actualBehavior',
      label: 'Actual behaviour',
      before: base.actualBehavior,
      after: target.actualBehavior,
    });
  }

  const baseServices = base.affectedServices.join(', ');
  const targetServices = target.affectedServices.join(', ');
  if (baseServices !== targetServices) {
    changes.push({
      field: 'affectedServices',
      label: 'Affected services',
      before: baseServices || '—',
      after: targetServices || '—',
    });
  }

  if (base.evidenceCount !== target.evidenceCount) {
    changes.push({
      field: 'evidenceCount',
      label: 'Evidence count',
      before: String(base.evidenceCount),
      after: String(target.evidenceCount),
    });
  }

  return changes;
}

function buildRuleDiffs(
  baseMap: Map<string, RuleSnapshotEntry>,
  targetMap: Map<string, RuleSnapshotEntry>,
): {
  ruleChanges: VersionRuleDiffItem[];
  changedRuleDescriptions: Map<string, string>;
} {
  const ruleChanges: VersionRuleDiffItem[] = [];
  const changedRuleDescriptions = new Map<string, string>();
  const allKeys = Array.from(
    new Set([...baseMap.keys(), ...targetMap.keys()]),
  ).sort((a, b) => a.localeCompare(b));

  for (const key of allKeys) {
    const b = baseMap.get(key);
    const t = targetMap.get(key);
    if (!b && t) {
      ruleChanges.push({
        ruleKey: key,
        name: t.name ?? key,
        changeType: 'ADDED',
        details: `Rule enabled in target version (severity: ${t.severity ?? 'HIGH'}).`,
      });
    } else if (b && !t) {
      ruleChanges.push({
        ruleKey: key,
        name: b.name ?? key,
        changeType: 'REMOVED',
        details: 'Rule was disabled or removed in target version.',
      });
    } else if (b && t) {
      const diffs: string[] = [];
      if ((b.version ?? 1) !== (t.version ?? 1)) {
        diffs.push(`version v${b.version ?? 1} -> v${t.version ?? 1}`);
      }
      if ((b.severity ?? 'HIGH') !== (t.severity ?? 'HIGH')) {
        diffs.push(`severity ${b.severity ?? 'HIGH'} -> ${t.severity ?? 'HIGH'}`);
      }
      if ((b.thresholdSeconds ?? null) !== (t.thresholdSeconds ?? null)) {
        diffs.push(
          `threshold ${b.thresholdSeconds ?? 'default'}s -> ${t.thresholdSeconds ?? 'default'}s`,
        );
      }
      if ((b.operator ?? null) !== (t.operator ?? null)) {
        diffs.push(`operator ${b.operator ?? '—'} -> ${t.operator ?? '—'}`);
      }
      if ((b.sourceService ?? null) !== (t.sourceService ?? null)) {
        diffs.push(
          `source ${b.sourceService ?? '—'} -> ${t.sourceService ?? '—'}`,
        );
      }
      if ((b.targetService ?? null) !== (t.targetService ?? null)) {
        diffs.push(
          `target ${b.targetService ?? '—'} -> ${t.targetService ?? '—'}`,
        );
      }
      if (diffs.length > 0) {
        const summary = diffs.join('; ');
        ruleChanges.push({
          ruleKey: key,
          name: t.name ?? b.name ?? key,
          changeType: 'MODIFIED',
          details: `Rule configuration modified (${summary}).`,
        });
        changedRuleDescriptions.set(key, summary);
      }
    }
  }

  return { ruleChanges, changedRuleDescriptions };
}

function resolveRuleConfigForVerification(
  projectId: string,
  entry: RuleSnapshotEntry,
  fallbackProjectRules?: IntegrityRuleConfig[],
): IntegrityRuleConfig | null {
  const predefined = PREDEFINED_RULES.find((p) => p.ruleKey === entry.ruleKey);
  const projectRule = fallbackProjectRules?.find(
    (r) => r.ruleKey === entry.ruleKey,
  );

  const conditionType =
    entry.conditionType ??
    predefined?.conditionType ??
    projectRule?.conditionType;
  if (!conditionType) return null;

  const nowIso = new Date(0).toISOString();
  return {
    id: entry.id ?? projectRule?.id ?? '',
    projectId,
    ruleKey: entry.ruleKey,
    name: entry.name ?? predefined?.name ?? projectRule?.name ?? entry.ruleKey,
    description: predefined?.description ?? projectRule?.description ?? null,
    category:
      entry.category ??
      predefined?.category ??
      projectRule?.category ??
      'CUSTOM_RULE_VIOLATION',
    conditionType,
    isPredefined: Boolean(predefined),
    enabled: true,
    severity:
      entry.severity ??
      projectRule?.severity ??
      predefined?.severity ??
      'HIGH',
    sourceService:
      entry.sourceService ??
      projectRule?.sourceService ??
      predefined?.sourceService ??
      null,
    targetService:
      entry.targetService ??
      projectRule?.targetService ??
      predefined?.targetService ??
      null,
    sourceField:
      entry.sourceField ??
      projectRule?.sourceField ??
      predefined?.sourceField ??
      null,
    targetField:
      entry.targetField ??
      projectRule?.targetField ??
      predefined?.targetField ??
      null,
    operator:
      entry.operator ?? projectRule?.operator ?? predefined?.operator ?? null,
    thresholdSeconds:
      entry.thresholdSeconds ??
      projectRule?.thresholdSeconds ??
      predefined?.thresholdSeconds ??
      null,
    expectedBehavior:
      entry.expectedBehavior ??
      projectRule?.expectedBehavior ??
      predefined?.expectedBehavior ??
      null,
    version: entry.version ?? projectRule?.version ?? 1,
    createdAt: projectRule?.createdAt ?? nowIso,
    updatedAt: projectRule?.updatedAt ?? nowIso,
  };
}

function calcPassRate(run: AnalysisRunSummary): number {
  if (run.checksPerformed <= 0) return 100;
  return Math.round((run.checksPassed / run.checksPerformed) * 1000) / 10;
}

export function compareVersionSnapshots(
  input: CompareVersionSnapshotsInput,
): VersionComparisonResponse {
  const baseRuleMap = parseRuleSnapshot(input.baseRuleSnapshot);
  const targetRuleMap = parseRuleSnapshot(input.targetRuleSnapshot);
  const { ruleChanges, changedRuleDescriptions } = buildRuleDiffs(
    baseRuleMap,
    targetRuleMap,
  );

  const baseItems = input.baseIssues.map(toComparisonIssueItem);
  const targetItems = input.targetIssues.map(toComparisonIssueItem);

  const baseByPrimary = new Map<string, VersionComparisonIssueItem>();
  for (const item of baseItems) {
    baseByPrimary.set(item.logicalKey, item);
  }
  const targetByPrimary = new Map<string, VersionComparisonIssueItem>();
  for (const item of targetItems) {
    targetByPrimary.set(item.logicalKey, item);
  }

  const matchedBaseIds = new Set<string>();
  const matchedTargetIds = new Set<string>();
  const persistentIssues: VersionPersistentIssueItem[] = [];
  const changedIssues: VersionChangedIssueItem[] = [];

  // 1) Primary logical match: ruleKey::transactionId::category
  for (const baseItem of baseItems) {
    const targetItem = targetByPrimary.get(baseItem.logicalKey);
    if (!targetItem) continue;

    matchedBaseIds.add(baseItem.issueId);
    matchedTargetIds.add(targetItem.issueId);

    const changes = diffIssueItems(baseItem, targetItem);
    if (changes.length === 0) {
      persistentIssues.push({
        logicalKey: baseItem.logicalKey,
        base: baseItem,
        target: targetItem,
      });
    } else {
      changedIssues.push({
        logicalKey: baseItem.logicalKey,
        base: baseItem,
        target: targetItem,
        changes,
      });
    }
  }

  // 2) Secondary logical match: ruleKey::transactionId (when unique on both unmatched sides, e.g., category edit)
  const unmatchedBase = baseItems.filter((b) => !matchedBaseIds.has(b.issueId));
  const unmatchedTarget = targetItems.filter(
    (t) => !matchedTargetIds.has(t.issueId),
  );

  const baseBySecondary = new Map<string, VersionComparisonIssueItem[]>();
  for (const b of unmatchedBase) {
    const key = buildSecondaryLogicalKey(b);
    const list = baseBySecondary.get(key) ?? [];
    list.push(b);
    baseBySecondary.set(key, list);
  }
  const targetBySecondary = new Map<string, VersionComparisonIssueItem[]>();
  for (const t of unmatchedTarget) {
    const key = buildSecondaryLogicalKey(t);
    const list = targetBySecondary.get(key) ?? [];
    list.push(t);
    targetBySecondary.set(key, list);
  }

  for (const [secKey, bList] of baseBySecondary.entries()) {
    const tList = targetBySecondary.get(secKey);
    if (!tList || bList.length !== 1 || tList.length !== 1) continue;
    const baseItem = bList[0]!;
    const targetItem = tList[0]!;
    matchedBaseIds.add(baseItem.issueId);
    matchedTargetIds.add(targetItem.issueId);

    const changes = diffIssueItems(baseItem, targetItem);
    if (changes.length === 0) {
      persistentIssues.push({
        logicalKey: baseItem.logicalKey,
        base: baseItem,
        target: targetItem,
      });
    } else {
      changedIssues.push({
        logicalKey: baseItem.logicalKey,
        base: baseItem,
        target: targetItem,
        changes,
      });
    }
  }

  // 3) Target transaction correlation for verifying missing findings
  const targetCorrelation = correlateTransactions(input.targetRecords);
  const targetGroupByTxn = new Map<string, CorrelatedTransactionGroup>();
  for (const grp of targetCorrelation.groups) {
    targetGroupByTxn.set(grp.transactionId, grp);
  }

  const baseTxnIds = new Set(input.baseRecords.map((r) => r.transaction_id));
  const targetTxnIds = new Set(
    input.targetRecords.map((r) => r.transaction_id),
  );

  const effectiveTargetMappings =
    input.targetVersion.configSnapshot?.serviceMappings ??
    input.projectServiceMappings;

  // 4) Base-only unmatched findings: verify rigorously before labeling Resolved
  const resolvedIssues: VersionResolvedIssueItem[] = [];
  const unverifiedMissingIssues: VersionUnverifiedMissingIssueItem[] = [];

  for (const baseItem of baseItems) {
    if (matchedBaseIds.has(baseItem.issueId)) continue;

    const targetRuleEntry = targetRuleMap.get(baseItem.ruleKey);
    if (!targetRuleEntry) {
      unverifiedMissingIssues.push({
        logicalKey: baseItem.logicalKey,
        issue: baseItem,
        reason: 'RULE_NOT_EVALUATED',
        explanation: `Rule "${baseItem.ruleKey}" was disabled or excluded in version ${input.targetVersion.versionNumber}, so absence is not verified as resolved.`,
      });
      continue;
    }

    if (input.targetRecords.length === 0) {
      unverifiedMissingIssues.push({
        logicalKey: baseItem.logicalKey,
        issue: baseItem,
        reason: 'TARGET_RECORDS_UNAVAILABLE',
        explanation: `Normalised transaction records for version ${input.targetVersion.versionNumber} are unavailable, so absence cannot be verified as resolved.`,
      });
      continue;
    }

    const targetGroup = targetGroupByTxn.get(baseItem.transactionId);
    if (!targetGroup) {
      unverifiedMissingIssues.push({
        logicalKey: baseItem.logicalKey,
        issue: baseItem,
        reason: 'TRANSACTION_NOT_IN_TARGET',
        explanation: `Transaction "${baseItem.transactionId}" does not exist in version ${input.targetVersion.versionNumber} dataset snapshot, so absence is not verified as resolved.`,
      });
      continue;
    }

    const ruleConfig = resolveRuleConfigForVerification(
      input.projectId,
      targetRuleEntry,
      input.fallbackProjectRules,
    );

    if (!ruleConfig) {
      unverifiedMissingIssues.push({
        logicalKey: baseItem.logicalKey,
        issue: baseItem,
        reason: 'CHECK_INCONCLUSIVE',
        explanation: `Rule configuration for "${baseItem.ruleKey}" could not be reconstructed to verify resolution on "${baseItem.transactionId}".`,
      });
      continue;
    }

    const evaluation = evaluateSingleRuleForGroup(
      ruleConfig,
      targetGroup,
      effectiveTargetMappings,
    );

    if (evaluation.outcome === 'PASS') {
      const ruleDiffSummary =
        changedRuleDescriptions.get(baseItem.ruleKey) ?? null;
      resolvedIssues.push({
        logicalKey: baseItem.logicalKey,
        issue: baseItem,
        verificationReason: 'VERIFIED_PASS',
        ruleConfigChanged: ruleDiffSummary !== null,
        ruleChangeSummary: ruleDiffSummary,
      });
    } else {
      unverifiedMissingIssues.push({
        logicalKey: baseItem.logicalKey,
        issue: baseItem,
        reason: 'CHECK_INCONCLUSIVE',
        explanation: `Transaction "${baseItem.transactionId}" is present in version ${input.targetVersion.versionNumber}, but rule "${baseItem.ruleKey}" returned INCONCLUSIVE (insufficient event/service evidence to confirm fix).`,
      });
    }
  }

  // 5) Target-only unmatched findings -> Newly detected issues
  const newlyDetectedIssues: VersionNewlyDetectedIssueItem[] = [];
  for (const targetItem of targetItems) {
    if (matchedTargetIds.has(targetItem.issueId)) continue;

    const ruleEvaluatedInBase = baseRuleMap.has(targetItem.ruleKey);
    const transactionExistedInBase =
      input.baseRecords.length > 0 && baseTxnIds.has(targetItem.transactionId);

    const classification: VersionNewlyDetectedIssueItem['classification'] =
      !ruleEvaluatedInBase
        ? 'NEW_OR_ENABLED_RULE'
        : transactionExistedInBase
          ? 'REGRESSION'
          : 'NEW_TRANSACTION';

    newlyDetectedIssues.push({
      logicalKey: targetItem.logicalKey,
      issue: targetItem,
      classification,
      transactionExistedInBase,
      ruleEvaluatedInBase,
    });
  }

  // 6) Transaction population delta across snapshots
  const addedTransactions: string[] = [];
  const removedTransactions: string[] = [];
  let commonCount = 0;

  for (const txnId of targetTxnIds) {
    if (baseTxnIds.has(txnId)) {
      commonCount += 1;
    } else {
      addedTransactions.push(txnId);
    }
  }
  for (const txnId of baseTxnIds) {
    if (!targetTxnIds.has(txnId)) {
      removedTransactions.push(txnId);
    }
  }

  addedTransactions.sort((a, b) => a.localeCompare(b));
  removedTransactions.sort((a, b) => a.localeCompare(b));

  const basePassRate = calcPassRate(input.baseRun);
  const targetPassRate = calcPassRate(input.targetRun);

  return {
    projectId: input.projectId,
    baseVersion: input.baseVersion,
    targetVersion: input.targetVersion,
    baseRun: input.baseRun,
    targetRun: input.targetRun,
    summary: {
      baseIssuesCount: baseItems.length,
      targetIssuesCount: targetItems.length,
      resolvedCount: resolvedIssues.length,
      unverifiedMissingCount: unverifiedMissingIssues.length,
      persistentCount: persistentIssues.length,
      newlyDetectedCount: newlyDetectedIssues.length,
      changedCount: changedIssues.length,
      basePassRate,
      targetPassRate,
      passRateDelta: Math.round((targetPassRate - basePassRate) * 10) / 10,
      checksPerformedDelta:
        input.targetRun.checksPerformed - input.baseRun.checksPerformed,
      transactionsDelta:
        input.targetRun.totalTransactions - input.baseRun.totalTransactions,
    },
    ruleChanges,
    resolvedIssues,
    unverifiedMissingIssues,
    persistentIssues,
    newlyDetectedIssues,
    changedIssues,
    transactionDelta: {
      baseTransactionCount: baseTxnIds.size,
      targetTransactionCount: targetTxnIds.size,
      commonCount,
      addedCount: addedTransactions.length,
      removedCount: removedTransactions.length,
      addedTransactionsSample: addedTransactions.slice(0, 25),
      removedTransactionsSample: removedTransactions.slice(0, 25),
    },
  };
}
