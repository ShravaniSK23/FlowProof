import {
  MVP_DEFAULTS,
  type IssueCategory,
  type RuleConditionType,
  type RuleOperator,
  type SeverityLevel,
} from '@flowproof/shared';

export interface PredefinedRuleDefinition {
  ruleKey: string;
  name: string;
  description: string;
  category: IssueCategory;
  conditionType: RuleConditionType;
  severity: SeverityLevel;
  sourceService: string;
  targetService: string | null;
  sourceField: string | null;
  targetField: string | null;
  operator: RuleOperator | null;
  thresholdSeconds: number | null;
  expectedBehavior: string;
}

export const PREDEFINED_RULES: readonly PredefinedRuleDefinition[] = [
  {
    ruleKey: 'PREDEFINED_DUPLICATE_LEDGER',
    name: 'Duplicate ledger credit check',
    description:
      'Detects when the same transaction receives more than one ledger credit entry.',
    category: 'DUPLICATE_LEDGER_ENTRY',
    conditionType: 'PREDEFINED',
    severity: 'HIGH',
    sourceService: 'ledger',
    targetService: 'payment',
    sourceField: 'event_type',
    targetField: null,
    operator: 'UNIQUE',
    thresholdSeconds: null,
    expectedBehavior:
      'Every successful payment must have at most one corresponding ledger credit.',
  },
  {
    ruleKey: 'PREDEFINED_MISSING_LEDGER',
    name: 'Missing ledger entry check',
    description:
      'Detects when a payment succeeds but no corresponding ledger credit record exists.',
    category: 'MISSING_LEDGER_RECORD',
    conditionType: 'PREDEFINED',
    severity: 'HIGH',
    sourceService: 'payment',
    targetService: 'ledger',
    sourceField: 'status',
    targetField: null,
    operator: 'REQUIRED',
    thresholdSeconds: null,
    expectedBehavior:
      'Every successful payment must have a corresponding ledger entry.',
  },
  {
    ruleKey: 'PREDEFINED_AMOUNT_MISMATCH',
    name: 'Payment-Ledger amount verification',
    description:
      'Verifies that payment amount and currency match the corresponding ledger credit.',
    category: 'AMOUNT_MISMATCH',
    conditionType: 'PREDEFINED',
    severity: 'CRITICAL',
    sourceService: 'payment',
    targetService: 'ledger',
    sourceField: 'amount',
    targetField: 'amount',
    operator: 'EQUALS',
    thresholdSeconds: null,
    expectedBehavior:
      'Payment amount and currency must match the corresponding ledger amount.',
  },
  {
    ruleKey: 'PREDEFINED_STATUS_INCONSISTENCY',
    name: 'Payment-Order status consistency',
    description:
      'Detects conflicting transaction states across payment and order services (for example, payment succeeded while order failed or remained pending).',
    category: 'STATUS_INCONSISTENCY',
    conditionType: 'PREDEFINED',
    severity: 'HIGH',
    sourceService: 'payment',
    targetService: 'order',
    sourceField: 'status',
    targetField: 'status',
    operator: 'EQUALS',
    thresholdSeconds: null,
    expectedBehavior:
      'Successful payments must correspond to confirmed or successful order statuses.',
  },
  {
    ruleKey: 'PREDEFINED_MISSING_ORDER',
    name: 'Missing order record check',
    description:
      'Detects when a payment record exists for a transaction without any order record.',
    category: 'MISSING_ORDER',
    conditionType: 'PREDEFINED',
    severity: 'MEDIUM',
    sourceService: 'payment',
    targetService: 'order',
    sourceField: null,
    targetField: null,
    operator: 'REQUIRED',
    thresholdSeconds: null,
    expectedBehavior:
      'Every payment transaction must have a corresponding order record.',
  },
  {
    ruleKey: 'PREDEFINED_DUPLICATE_WEBHOOK',
    name: 'Duplicate webhook detection',
    description:
      'Detects duplicate webhook events recorded for the same transaction or event ID.',
    category: 'DUPLICATE_WEBHOOK',
    conditionType: 'PREDEFINED',
    severity: 'MEDIUM',
    sourceService: 'webhook',
    targetService: null,
    sourceField: 'event_id',
    targetField: null,
    operator: 'UNIQUE',
    thresholdSeconds: null,
    expectedBehavior:
      'Each webhook event for a transaction should be recorded only once.',
  },
  {
    ruleKey: 'PREDEFINED_SEQUENCE_AND_DELAY',
    name: 'Event sequence and delay threshold',
    description:
      'Detects out-of-order cross-service events and events exceeding the configured delay threshold.',
    category: 'DELAYED_EVENT',
    conditionType: 'PREDEFINED',
    severity: 'MEDIUM',
    sourceService: 'payment',
    targetService: 'ledger',
    sourceField: 'timestamp',
    targetField: 'timestamp',
    operator: 'LESS_THAN',
    thresholdSeconds: MVP_DEFAULTS.DEFAULT_DELAY_THRESHOLD_SECONDS,
    expectedBehavior:
      'Downstream events must follow payment in valid order within the configured time threshold.',
  },
  {
    ruleKey: 'PREDEFINED_REFUND_INCONSISTENCY',
    name: 'Refund consistency verification',
    description:
      'Detects refunds recorded in payment records that are missing or mismatched in ledger records.',
    category: 'REFUND_INCONSISTENCY',
    conditionType: 'PREDEFINED',
    severity: 'HIGH',
    sourceService: 'payment',
    targetService: 'ledger',
    sourceField: 'amount',
    targetField: 'amount',
    operator: 'EQUALS',
    thresholdSeconds: null,
    expectedBehavior:
      'Every refund in payment records must have a matching refund entry in the ledger.',
  },
] as const;
