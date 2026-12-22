-- CreateEnum
CREATE TYPE "SimulationOutcome" AS ENUM ('DETECTED', 'NOT_DETECTED', 'INCONCLUSIVE', 'INJECTION_FAILED');

-- AlterTable
ALTER TABLE "simulation_runs" ADD COLUMN     "actual_findings" JSONB,
ADD COLUMN     "evidence_references" JSONB,
ADD COLUMN     "expected_findings" JSONB,
ADD COLUMN     "injection_succeeded" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "mutation_summary" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "outcome" "SimulationOutcome" NOT NULL DEFAULT 'NOT_DETECTED';
