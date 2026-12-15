-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "service_mappings" JSONB NOT NULL DEFAULT '{}';
