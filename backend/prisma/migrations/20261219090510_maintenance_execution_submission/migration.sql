-- AlterTable
ALTER TABLE "maintenance_execution" ADD COLUMN     "submission_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_execution_submission_id_plan_item_id_key" ON "maintenance_execution"("submission_id", "plan_item_id");
