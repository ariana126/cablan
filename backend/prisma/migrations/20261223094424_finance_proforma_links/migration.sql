-- AlterTable
ALTER TABLE "proforma_status_move" ADD COLUMN     "linked_reference" TEXT;

-- CreateTable
CREATE TABLE "proforma_link" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "target_reference" TEXT NOT NULL,
    "reason" TEXT,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "linked_at" TIMESTAMPTZ NOT NULL,
    "removed_by_user_id" TEXT,
    "removed_by_name" TEXT,
    "removed_at" TIMESTAMPTZ,
    "removal_reason" TEXT,
    "removed_version" INTEGER,

    CONSTRAINT "proforma_link_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "proforma_link_reference_position_key" ON "proforma_link"("reference", "position");

-- AddForeignKey
ALTER TABLE "proforma_link" ADD CONSTRAINT "proforma_link_reference_fkey" FOREIGN KEY ("reference") REFERENCES "proforma_status"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma cannot express a partial index or a CHECK: added to the draft at
-- creation. A pro-forma holds one link in force at most; a removed one no
-- longer counts.
CREATE UNIQUE INDEX "proforma_link_in_force_key" ON "proforma_link"("reference") WHERE "removed_at" IS NULL;

-- An old pro-forma has one replacement in force at most, whichever
-- pro-forma holds it; add-ons are not limited.
CREATE UNIQUE INDEX "proforma_link_replacement_in_force_key" ON "proforma_link"("target_reference") WHERE "removed_at" IS NULL AND "kind" = 'replacement';

-- A replacement has a reason, no pro-forma is linked to itself, and a link
-- is removed whole.
ALTER TABLE "proforma_link" ADD CONSTRAINT "proforma_link_reason_check"
  CHECK ("kind" <> 'replacement' OR "reason" IS NOT NULL);

ALTER TABLE "proforma_link" ADD CONSTRAINT "proforma_link_target_check"
  CHECK ("target_reference" <> "reference");

ALTER TABLE "proforma_link" ADD CONSTRAINT "proforma_link_removal_check"
  CHECK (num_nonnulls("removed_by_user_id", "removed_by_name", "removed_at", "removal_reason", "removed_version") IN (0, 5));
