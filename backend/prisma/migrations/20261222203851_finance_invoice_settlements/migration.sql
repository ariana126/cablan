-- AlterTable
ALTER TABLE "customer_account_entry" ADD COLUMN     "invoice_obligation_id" TEXT,
ADD COLUMN     "invoice_reference" TEXT;

-- AlterTable
ALTER TABLE "customer_account_settlement" ADD COLUMN     "invoice_obligation_id" TEXT,
ADD COLUMN     "invoice_reference" TEXT;

-- CreateIndex
CREATE INDEX "customer_account_settlement_invoice_reference_idx" ON "customer_account_settlement"("invoice_reference");

-- AddForeignKey
ALTER TABLE "customer_account_settlement" ADD CONSTRAINT "customer_account_settlement_invoice_obligation_id_fkey" FOREIGN KEY ("invoice_obligation_id") REFERENCES "invoice_obligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma cannot express a CHECK: added to the draft at creation. A row
-- names one obligation at most, a pro-forma's or an invoice's own, never
-- both; the invoice's pair is set together. Every row stored before has no
-- invoice pair, so all of them satisfy it unchanged.
ALTER TABLE "customer_account_settlement" ADD CONSTRAINT "customer_account_settlement_one_obligation_check"
  CHECK (
    (num_nonnulls("proforma_reference", "obligation_id") = 0 OR num_nonnulls("invoice_reference", "invoice_obligation_id") = 0)
    AND num_nonnulls("invoice_reference", "invoice_obligation_id") <> 1
  );

ALTER TABLE "customer_account_entry" ADD CONSTRAINT "customer_account_entry_one_obligation_check"
  CHECK (
    (num_nonnulls("proforma_reference", "obligation_id") = 0 OR num_nonnulls("invoice_reference", "invoice_obligation_id") = 0)
    AND num_nonnulls("invoice_reference", "invoice_obligation_id") <> 1
  );
