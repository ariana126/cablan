-- CreateTable
CREATE TABLE "invoice_agreement" (
    "reference" TEXT NOT NULL,
    "version" INTEGER NOT NULL,

    CONSTRAINT "invoice_agreement_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "invoice_term" (
    "reference" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "amount_kind" TEXT NOT NULL,
    "amount" BIGINT,
    "methods" TEXT[],
    "due_basis" TEXT NOT NULL,
    "due_date" DATE,
    "due_days" INTEGER,

    CONSTRAINT "invoice_term_pkey" PRIMARY KEY ("reference","position")
);

-- CreateTable
CREATE TABLE "invoice_obligation" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "term_position" INTEGER NOT NULL,
    "term_title" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "due_date" DATE NOT NULL,
    "methods" TEXT[],
    "state" TEXT NOT NULL,
    "out_reason" TEXT,
    "out_at" TIMESTAMPTZ,
    "out_version" INTEGER,

    CONSTRAINT "invoice_obligation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_agreement_entry" (
    "reference" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "reason" TEXT,

    CONSTRAINT "invoice_agreement_entry_pkey" PRIMARY KEY ("reference","position")
);

-- CreateIndex
CREATE UNIQUE INDEX "invoice_obligation_reference_position_key" ON "invoice_obligation"("reference", "position");

-- AddForeignKey
ALTER TABLE "invoice_term" ADD CONSTRAINT "invoice_term_reference_fkey" FOREIGN KEY ("reference") REFERENCES "invoice_agreement"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_obligation" ADD CONSTRAINT "invoice_obligation_reference_fkey" FOREIGN KEY ("reference") REFERENCES "invoice_agreement"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_agreement_entry" ADD CONSTRAINT "invoice_agreement_entry_reference_fkey" FOREIGN KEY ("reference") REFERENCES "invoice_agreement"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;
