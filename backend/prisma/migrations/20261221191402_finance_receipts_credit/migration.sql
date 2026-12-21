-- CreateTable
CREATE TABLE "customer_account" (
    "detail_code" TEXT NOT NULL,
    "opening_credit" BIGINT NOT NULL,
    "version" INTEGER NOT NULL,

    CONSTRAINT "customer_account_pkey" PRIMARY KEY ("detail_code")
);

-- CreateTable
CREATE TABLE "customer_account_settlement" (
    "id" TEXT NOT NULL,
    "detail_code" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "receipt_reference" TEXT,
    "proforma_reference" TEXT,
    "obligation_id" TEXT,
    "amount" BIGINT NOT NULL,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "made_at" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL,
    "undone_by_user_id" TEXT,
    "undone_by_name" TEXT,
    "undone_at" TIMESTAMPTZ,
    "undo_reason" TEXT,
    "undone_version" INTEGER,

    CONSTRAINT "customer_account_settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_account_set_aside" (
    "id" TEXT NOT NULL,
    "detail_code" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "receipt_reference" TEXT NOT NULL,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "set_aside_at" TIMESTAMPTZ NOT NULL,
    "reason" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "brought_back_by_user_id" TEXT,
    "brought_back_by_name" TEXT,
    "brought_back_at" TIMESTAMPTZ,
    "brought_back_reason" TEXT,
    "brought_back_version" INTEGER,

    CONSTRAINT "customer_account_set_aside_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_account_entry" (
    "detail_code" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL,
    "reason" TEXT,
    "amount" BIGINT,
    "receipt_reference" TEXT,
    "proforma_reference" TEXT,
    "obligation_id" TEXT,
    "settlement_id" TEXT,

    CONSTRAINT "customer_account_entry_pkey" PRIMARY KEY ("detail_code","position")
);

-- CreateIndex
CREATE INDEX "customer_account_settlement_proforma_reference_idx" ON "customer_account_settlement"("proforma_reference");

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_settlement_detail_code_position_key" ON "customer_account_settlement"("detail_code", "position");

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_set_aside_detail_code_position_key" ON "customer_account_set_aside"("detail_code", "position");

-- AddForeignKey
ALTER TABLE "customer_account_settlement" ADD CONSTRAINT "customer_account_settlement_detail_code_fkey" FOREIGN KEY ("detail_code") REFERENCES "customer_account"("detail_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_settlement" ADD CONSTRAINT "customer_account_settlement_obligation_id_fkey" FOREIGN KEY ("obligation_id") REFERENCES "proforma_obligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_set_aside" ADD CONSTRAINT "customer_account_set_aside_detail_code_fkey" FOREIGN KEY ("detail_code") REFERENCES "customer_account"("detail_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_entry" ADD CONSTRAINT "customer_account_entry_detail_code_fkey" FOREIGN KEY ("detail_code") REFERENCES "customer_account"("detail_code") ON DELETE RESTRICT ON UPDATE CASCADE;
