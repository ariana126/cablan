-- AlterTable
ALTER TABLE "proforma_obligation" ADD COLUMN     "conversion_id" TEXT;

-- AlterTable
ALTER TABLE "proforma_status_move" ADD COLUMN     "invoice_reference" TEXT;

-- CreateTable
CREATE TABLE "proforma_invoice_conversion" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "invoice_reference" TEXT NOT NULL,
    "invoice_amount" BIGINT NOT NULL,
    "prepayment_share" BIGINT NOT NULL,
    "surplus" BIGINT NOT NULL,
    "reason" TEXT,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "converted_at" TIMESTAMPTZ NOT NULL,
    "undone_by_user_id" TEXT,
    "undone_by_name" TEXT,
    "undone_at" TIMESTAMPTZ,
    "undo_reason" TEXT,
    "undone_version" INTEGER,

    CONSTRAINT "proforma_invoice_conversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proforma_conversion_shrink" (
    "conversion_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "forecast_id" TEXT NOT NULL,
    "shrink" BIGINT NOT NULL,
    "returned_id" TEXT,
    "delivery_date" DATE,

    CONSTRAINT "proforma_conversion_shrink_pkey" PRIMARY KEY ("conversion_id","position")
);

-- CreateIndex
CREATE UNIQUE INDEX "proforma_invoice_conversion_reference_position_key" ON "proforma_invoice_conversion"("reference", "position");

-- AddForeignKey
ALTER TABLE "proforma_obligation" ADD CONSTRAINT "proforma_obligation_conversion_id_fkey" FOREIGN KEY ("conversion_id") REFERENCES "proforma_invoice_conversion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proforma_invoice_conversion" ADD CONSTRAINT "proforma_invoice_conversion_reference_fkey" FOREIGN KEY ("reference") REFERENCES "proforma_status"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proforma_conversion_shrink" ADD CONSTRAINT "proforma_conversion_shrink_conversion_id_fkey" FOREIGN KEY ("conversion_id") REFERENCES "proforma_invoice_conversion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
