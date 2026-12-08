-- CreateEnum
CREATE TYPE "DatasetStatus" AS ENUM ('VALIDATED', 'FAILED', 'NORMALISED');

-- CreateEnum
CREATE TYPE "SourceFileKind" AS ENUM ('PROJECT_INFO', 'FIELD_MAPPING', 'INTEGRITY_RULES', 'FAILURE_SCENARIOS', 'DATASET');

-- CreateTable
CREATE TABLE "datasets" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "uploaded_by_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "upload_type" TEXT NOT NULL,
    "status" "DatasetStatus" NOT NULL DEFAULT 'VALIDATED',
    "original_filename" TEXT NOT NULL,
    "storage_path" TEXT,
    "total_size_bytes" INTEGER NOT NULL,
    "file_count" INTEGER NOT NULL,
    "record_count" INTEGER NOT NULL DEFAULT 0,
    "validation_summary" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "datasets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_files" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "service_name" TEXT,
    "file_kind" "SourceFileKind" NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "record_count" INTEGER NOT NULL DEFAULT 0,
    "detected_fields" TEXT[],
    "storage_path" TEXT,
    "validation_status" TEXT NOT NULL,
    "validation_errors" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "datasets_project_id_created_at_idx" ON "datasets"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "datasets_uploaded_by_id_idx" ON "datasets"("uploaded_by_id");

-- CreateIndex
CREATE INDEX "source_files_dataset_id_idx" ON "source_files"("dataset_id");

-- CreateIndex
CREATE INDEX "source_files_project_id_idx" ON "source_files"("project_id");

-- AddForeignKey
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
