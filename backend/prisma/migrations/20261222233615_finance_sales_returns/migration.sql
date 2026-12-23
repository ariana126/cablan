-- AlterTable
ALTER TABLE "customer_account_entry" ADD COLUMN     "return_decision_id" TEXT;

-- AlterTable
ALTER TABLE "customer_account_settlement" ADD COLUMN     "return_decision_id" TEXT;

-- AlterTable
ALTER TABLE "proforma_obligation" ADD COLUMN     "return_decision_id" TEXT;

-- AlterTable
ALTER TABLE "proforma_status_move" ADD COLUMN     "return_decision_id" TEXT;

-- CreateTable
CREATE TABLE "customer_account_return_decision" (
    "id" TEXT NOT NULL,
    "detail_code" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "part_reference" TEXT NOT NULL,
    "invoice_reference" TEXT NOT NULL,
    "proforma_reference" TEXT,
    "amount" BIGINT NOT NULL,
    "reduction" BIGINT NOT NULL,
    "credit" BIGINT NOT NULL,
    "forecast_amount" BIGINT,
    "forecast_date" DATE,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "decided_at" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL,
    "undone_by_user_id" TEXT,
    "undone_by_name" TEXT,
    "undone_at" TIMESTAMPTZ,
    "undo_reason" TEXT,
    "undone_version" INTEGER,

    CONSTRAINT "customer_account_return_decision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_account_return_decision_invoice_reference_idx" ON "customer_account_return_decision"("invoice_reference");

-- CreateIndex
CREATE INDEX "customer_account_return_decision_proforma_reference_idx" ON "customer_account_return_decision"("proforma_reference");

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_return_decision_detail_code_position_key" ON "customer_account_return_decision"("detail_code", "position");

-- AddForeignKey
ALTER TABLE "proforma_status_move" ADD CONSTRAINT "proforma_status_move_return_decision_id_fkey" FOREIGN KEY ("return_decision_id") REFERENCES "customer_account_return_decision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proforma_obligation" ADD CONSTRAINT "proforma_obligation_return_decision_id_fkey" FOREIGN KEY ("return_decision_id") REFERENCES "customer_account_return_decision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_settlement" ADD CONSTRAINT "customer_account_settlement_return_decision_id_fkey" FOREIGN KEY ("return_decision_id") REFERENCES "customer_account_return_decision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_return_decision" ADD CONSTRAINT "customer_account_return_decision_detail_code_fkey" FOREIGN KEY ("detail_code") REFERENCES "customer_account"("detail_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_entry" ADD CONSTRAINT "customer_account_entry_return_decision_id_fkey" FOREIGN KEY ("return_decision_id") REFERENCES "customer_account_return_decision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma cannot express a partial index or a CHECK: added to the draft at
-- creation. A return has one decision in force at most, whichever account
-- made it; an undone one no longer counts.
CREATE UNIQUE INDEX "customer_account_return_decision_in_force_key" ON "customer_account_return_decision"("part_reference") WHERE "undone_at" IS NULL;

-- A decision applies the return exactly, puts nothing but a pro-forma's
-- goods back into forecast, and is undone whole.
ALTER TABLE "customer_account_return_decision" ADD CONSTRAINT "customer_account_return_decision_amounts_check"
  CHECK ("amount" > 0 AND "reduction" >= 0 AND "credit" >= 0 AND "reduction" + "credit" = "amount");

ALTER TABLE "customer_account_return_decision" ADD CONSTRAINT "customer_account_return_decision_forecast_check"
  CHECK (
    num_nonnulls("forecast_amount", "forecast_date") = 0
    OR (num_nonnulls("forecast_amount", "forecast_date", "proforma_reference") = 3 AND "forecast_amount" BETWEEN 1 AND "amount")
  );

ALTER TABLE "customer_account_return_decision" ADD CONSTRAINT "customer_account_return_decision_undo_check"
  CHECK (num_nonnulls("undone_by_user_id", "undone_by_name", "undone_at", "undo_reason", "undone_version") IN (0, 5));

-- A return decision's settlements name it, and no other settlement names
-- one. Every row stored before is of another kind with none, so all of them
-- satisfy it unchanged.
ALTER TABLE "customer_account_settlement" ADD CONSTRAINT "customer_account_settlement_return_decision_check"
  CHECK (("kind" IN ('return', 'return-credit')) = ("return_decision_id" IS NOT NULL));
