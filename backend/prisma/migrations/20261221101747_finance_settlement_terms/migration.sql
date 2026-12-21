-- CreateTable
CREATE TABLE "proforma_settlement_term" (
    "reference" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "prepayment" BOOLEAN NOT NULL,
    "amount_kind" TEXT NOT NULL,
    "amount" BIGINT,
    "methods" TEXT[],
    "due_basis" TEXT NOT NULL,
    "due_date" DATE,
    "due_days" INTEGER,
    "delivery_number" INTEGER,

    CONSTRAINT "proforma_settlement_term_pkey" PRIMARY KEY ("reference","position")
);

-- CreateTable
CREATE TABLE "proforma_delivery" (
    "reference" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "date" DATE,
    "note" TEXT,

    CONSTRAINT "proforma_delivery_pkey" PRIMARY KEY ("reference","number")
);

-- CreateTable
CREATE TABLE "proforma_obligation" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "term_position" INTEGER NOT NULL,
    "term_title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "due_date" DATE NOT NULL,
    "methods" TEXT[],
    "state" TEXT NOT NULL,
    "out_reason" TEXT,
    "out_at" TIMESTAMPTZ,
    "out_version" INTEGER,

    CONSTRAINT "proforma_obligation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "proforma_obligation_reference_position_key" ON "proforma_obligation"("reference", "position");

-- AddForeignKey
ALTER TABLE "proforma_settlement_term" ADD CONSTRAINT "proforma_settlement_term_reference_fkey" FOREIGN KEY ("reference") REFERENCES "proforma_status"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proforma_delivery" ADD CONSTRAINT "proforma_delivery_reference_fkey" FOREIGN KEY ("reference") REFERENCES "proforma_status"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proforma_obligation" ADD CONSTRAINT "proforma_obligation_reference_fkey" FOREIGN KEY ("reference") REFERENCES "proforma_status"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;
