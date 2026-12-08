-- AlterTable
ALTER TABLE "datasets" ADD COLUMN     "field_mapping_config" JSONB;

-- CreateTable
CREATE TABLE "transaction_records" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "source_file_id" TEXT NOT NULL,
    "record_index" INTEGER NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "event_id" TEXT,
    "service_name" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" DECIMAL(18,4),
    "currency" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "raw_payload" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transaction_records_project_id_dataset_id_idx" ON "transaction_records"("project_id", "dataset_id");

-- CreateIndex
CREATE INDEX "transaction_records_project_id_transaction_id_idx" ON "transaction_records"("project_id", "transaction_id");

-- CreateIndex
CREATE INDEX "transaction_records_dataset_id_transaction_id_idx" ON "transaction_records"("dataset_id", "transaction_id");

-- CreateIndex
CREATE INDEX "transaction_records_source_file_id_idx" ON "transaction_records"("source_file_id");

-- AddForeignKey
ALTER TABLE "transaction_records" ADD CONSTRAINT "transaction_records_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_records" ADD CONSTRAINT "transaction_records_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_records" ADD CONSTRAINT "transaction_records_source_file_id_fkey" FOREIGN KEY ("source_file_id") REFERENCES "source_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
