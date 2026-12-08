-- CreateEnum
CREATE TYPE "SeverityLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "IssueStatus" AS ENUM ('OPEN', 'UNDER_INVESTIGATION', 'RESOLVED', 'REOPENED');

-- CreateEnum
CREATE TYPE "RuleConditionType" AS ENUM ('PREDEFINED', 'REQUIRED', 'UNIQUE', 'COMPARE', 'SEQUENCE_DELAY');

-- CreateEnum
CREATE TYPE "IssueCategory" AS ENUM ('DUPLICATE_LEDGER_ENTRY', 'MISSING_LEDGER_RECORD', 'AMOUNT_MISMATCH', 'STATUS_INCONSISTENCY', 'MISSING_ORDER', 'DUPLICATE_WEBHOOK', 'UNEXPECTED_SEQUENCE', 'DELAYED_EVENT', 'REFUND_INCONSISTENCY', 'CUSTOM_RULE_VIOLATION');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "integrity_rules" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "rule_key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" "IssueCategory" NOT NULL,
    "condition_type" "RuleConditionType" NOT NULL,
    "is_predefined" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "severity" "SeverityLevel" NOT NULL DEFAULT 'HIGH',
    "source_service" TEXT,
    "target_service" TEXT,
    "source_field" TEXT,
    "target_field" TEXT,
    "operator" TEXT,
    "threshold_seconds" INTEGER,
    "expected_behavior" TEXT,
    "config" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integrity_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_runs" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "triggered_by_id" TEXT,
    "status" "RunStatus" NOT NULL DEFAULT 'COMPLETED',
    "total_records" INTEGER NOT NULL,
    "total_transactions" INTEGER NOT NULL,
    "checks_performed" INTEGER NOT NULL,
    "checks_passed" INTEGER NOT NULL,
    "checks_failed" INTEGER NOT NULL,
    "inconclusive_checks" INTEGER NOT NULL DEFAULT 0,
    "issues_found" INTEGER NOT NULL,
    "rule_snapshot" JSONB NOT NULL,
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analysis_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issues" (
    "id" TEXT NOT NULL,
    "issue_code" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "analysis_run_id" TEXT NOT NULL,
    "rule_id" TEXT,
    "rule_key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "affected_services" TEXT[],
    "category" "IssueCategory" NOT NULL,
    "severity" "SeverityLevel" NOT NULL,
    "status" "IssueStatus" NOT NULL DEFAULT 'OPEN',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "expected_behavior" TEXT NOT NULL,
    "actual_behavior" TEXT NOT NULL,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "transaction_record_id" TEXT,
    "service_name" TEXT NOT NULL,
    "violating_fields" TEXT[],
    "record_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "integrity_rules_project_id_idx" ON "integrity_rules"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "integrity_rules_project_id_rule_key_key" ON "integrity_rules"("project_id", "rule_key");

-- CreateIndex
CREATE INDEX "analysis_runs_project_id_created_at_idx" ON "analysis_runs"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "analysis_runs_dataset_id_idx" ON "analysis_runs"("dataset_id");

-- CreateIndex
CREATE INDEX "issues_project_id_status_idx" ON "issues"("project_id", "status");

-- CreateIndex
CREATE INDEX "issues_project_id_fingerprint_idx" ON "issues"("project_id", "fingerprint");

-- CreateIndex
CREATE INDEX "issues_analysis_run_id_idx" ON "issues"("analysis_run_id");

-- CreateIndex
CREATE INDEX "issues_project_id_transaction_id_idx" ON "issues"("project_id", "transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "issues_project_id_issue_code_key" ON "issues"("project_id", "issue_code");

-- CreateIndex
CREATE INDEX "evidence_issue_id_idx" ON "evidence"("issue_id");

-- CreateIndex
CREATE INDEX "evidence_project_id_idx" ON "evidence"("project_id");

-- AddForeignKey
ALTER TABLE "integrity_rules" ADD CONSTRAINT "integrity_rules_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_runs" ADD CONSTRAINT "analysis_runs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_runs" ADD CONSTRAINT "analysis_runs_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_runs" ADD CONSTRAINT "analysis_runs_triggered_by_id_fkey" FOREIGN KEY ("triggered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_analysis_run_id_fkey" FOREIGN KEY ("analysis_run_id") REFERENCES "analysis_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "integrity_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_transaction_record_id_fkey" FOREIGN KEY ("transaction_record_id") REFERENCES "transaction_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;
