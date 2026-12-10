-- CreateTable
CREATE TABLE "simulation_runs" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "triggered_by_id" TEXT,
    "scenario_key" TEXT NOT NULL,
    "scenario_name" TEXT NOT NULL,
    "parameters" JSONB NOT NULL,
    "affected_transaction_id" TEXT NOT NULL,
    "expected_behavior" TEXT NOT NULL,
    "observed_result" TEXT NOT NULL,
    "detected" BOOLEAN NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'COMPLETED',
    "total_records" INTEGER NOT NULL,
    "issues_found" INTEGER NOT NULL,
    "simulated_issues" JSONB NOT NULL,
    "simulated_records_sample" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "simulation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "simulation_runs_project_id_created_at_idx" ON "simulation_runs"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "simulation_runs_dataset_id_idx" ON "simulation_runs"("dataset_id");

-- AddForeignKey
ALTER TABLE "simulation_runs" ADD CONSTRAINT "simulation_runs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulation_runs" ADD CONSTRAINT "simulation_runs_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulation_runs" ADD CONSTRAINT "simulation_runs_triggered_by_id_fkey" FOREIGN KEY ("triggered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
