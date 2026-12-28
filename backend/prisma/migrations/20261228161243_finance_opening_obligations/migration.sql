-- AlterTable
ALTER TABLE "customer_account_entry" ADD COLUMN     "opening_obligation_id" TEXT;

-- AlterTable
ALTER TABLE "customer_account_settlement" ADD COLUMN     "opening_obligation_id" TEXT;

-- CreateTable
CREATE TABLE "customer_account_opening_obligation" (
    "id" TEXT NOT NULL,
    "detail_code" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "amount" BIGINT NOT NULL,
    "due_date" DATE NOT NULL,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ NOT NULL,
    "reason" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "undone_by_user_id" TEXT,
    "undone_by_name" TEXT,
    "undone_at" TIMESTAMPTZ,
    "undo_reason" TEXT,
    "undone_version" INTEGER,

    CONSTRAINT "customer_account_opening_obligation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_opening_obligation_detail_code_position_key" ON "customer_account_opening_obligation"("detail_code", "position");

-- AddForeignKey
ALTER TABLE "customer_account_settlement" ADD CONSTRAINT "customer_account_settlement_opening_obligation_id_fkey" FOREIGN KEY ("opening_obligation_id") REFERENCES "customer_account_opening_obligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_entry" ADD CONSTRAINT "customer_account_entry_opening_obligation_id_fkey" FOREIGN KEY ("opening_obligation_id") REFERENCES "customer_account_opening_obligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_opening_obligation" ADD CONSTRAINT "customer_account_opening_obligation_detail_code_fkey" FOREIGN KEY ("detail_code") REFERENCES "customer_account"("detail_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma cannot express a CHECK: added to the draft at creation.
ALTER TABLE "customer_account_opening_obligation" ADD CONSTRAINT "customer_account_opening_obligation_amount_check"
  CHECK ("amount" > 0);

ALTER TABLE "customer_account_opening_obligation" ADD CONSTRAINT "customer_account_opening_obligation_undo_check"
  CHECK (num_nonnulls("undone_by_user_id", "undone_by_name", "undone_at", "undo_reason", "undone_version") IN (0, 5));

-- A row names one obligation at most: a pro-forma's, an invoice's own, or an
-- opening one. The invoice's pair is set together. Every row stored before
-- has no opening obligation, so all of them satisfy these unchanged.
ALTER TABLE "customer_account_settlement" DROP CONSTRAINT "customer_account_settlement_one_obligation_check";
ALTER TABLE "customer_account_settlement" ADD CONSTRAINT "customer_account_settlement_one_obligation_check"
  CHECK (
    (num_nonnulls("proforma_reference", "obligation_id") > 0)::int
      + (num_nonnulls("invoice_reference", "invoice_obligation_id") > 0)::int
      + num_nonnulls("opening_obligation_id") <= 1
    AND num_nonnulls("invoice_reference", "invoice_obligation_id") <> 1
  );

ALTER TABLE "customer_account_entry" DROP CONSTRAINT "customer_account_entry_one_obligation_check";
ALTER TABLE "customer_account_entry" ADD CONSTRAINT "customer_account_entry_one_obligation_check"
  CHECK (
    (num_nonnulls("proforma_reference", "obligation_id") > 0)::int
      + (num_nonnulls("invoice_reference", "invoice_obligation_id") > 0)::int
      + num_nonnulls("opening_obligation_id") <= 1
    AND num_nonnulls("invoice_reference", "invoice_obligation_id") <> 1
  );
