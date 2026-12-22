-- CreateTable
CREATE TABLE "customer_account_cheque_wait" (
    "id" TEXT NOT NULL,
    "detail_code" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "receipt_reference" TEXT NOT NULL,
    "bounce_reference" TEXT NOT NULL,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "awaited_at" TIMESTAMPTZ NOT NULL,
    "reason" TEXT NOT NULL,
    "version" INTEGER NOT NULL,

    CONSTRAINT "customer_account_cheque_wait_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_cheque_wait_detail_code_position_key" ON "customer_account_cheque_wait"("detail_code", "position");

-- AddForeignKey
ALTER TABLE "customer_account_cheque_wait" ADD CONSTRAINT "customer_account_cheque_wait_detail_code_fkey" FOREIGN KEY ("detail_code") REFERENCES "customer_account"("detail_code") ON DELETE RESTRICT ON UPDATE CASCADE;
