import type {
  SimulationScenarioDefinition,
  SimulationScenarioKey,
} from '@flowproof/shared';
import { amountMismatchScenario } from './scenarios/amount-mismatch';
import { concurrentRequestsScenario } from './scenarios/concurrent-requests';
import { delayedEventScenario } from './scenarios/delayed-event';
import { duplicateTransactionRequestScenario } from './scenarios/duplicate-transaction-request';
import { duplicateWebhookScenario } from './scenarios/duplicate-webhook';
import { missingEventScenario } from './scenarios/missing-event';
import { outOfOrderEventsScenario } from './scenarios/out-of-order-events';
import type { FailureScenarioModule } from './scenarios/scenario-types';
import { serviceFailureScenario } from './scenarios/service-failure';

const SCENARIO_MODULES: readonly FailureScenarioModule[] = [
  duplicateWebhookScenario,
  duplicateTransactionRequestScenario,
  missingEventScenario,
  delayedEventScenario,
  amountMismatchScenario,
  serviceFailureScenario,
  concurrentRequestsScenario,
  outOfOrderEventsScenario,
] as const;

const SCENARIO_MAP = new Map<SimulationScenarioKey, FailureScenarioModule>(
  SCENARIO_MODULES.map((mod) => [mod.definition.key, mod]),
);

export const SCENARIO_DEFINITIONS: readonly SimulationScenarioDefinition[] =
  SCENARIO_MODULES.map((mod) => mod.definition);

export function getScenarioModule(
  key: SimulationScenarioKey,
): FailureScenarioModule {
  const mod = SCENARIO_MAP.get(key);
  if (!mod) {
    throw new Error(`Unknown simulation scenario: ${key}`);
  }
  return mod;
}
