-- CreateTable
CREATE TABLE "customer_account_receipt_decision" (
    "id" TEXT NOT NULL,
    "detail_code" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "receipt_reference" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "made_at" TIMESTAMPTZ NOT NULL,
    "reason" TEXT,
    "version" INTEGER NOT NULL,

    CONSTRAINT "customer_account_receipt_decision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_receipt_decision_detail_code_position_key" ON "customer_account_receipt_decision"("detail_code", "position");

-- AddForeignKey
ALTER TABLE "customer_account_receipt_decision" ADD CONSTRAINT "customer_account_receipt_decision_detail_code_fkey" FOREIGN KEY ("detail_code") REFERENCES "customer_account"("detail_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Written by hand from here on: added to the draft at creation.
ALTER TABLE "customer_account_receipt_decision" ADD CONSTRAINT "customer_account_receipt_decision_kind_check"
  CHECK ("kind" IN ('to-sales', 'set-aside'));

-- What was decided before the treasurer: each old set-aside, and a
-- bring-back as an allocation to sales. Then each receipt sales still uses
-- (an active allocation or credit move) that no set-aside names, allocated
-- to sales as its earliest active use was made. Any other receipt has no
-- decision: it is pending. An account's version grows with every write, so
-- it is the order of the acts; one write can use several receipts, so ties
-- go by receipt. `customer_account_set_aside` and the accounts' versions
-- stay as they are.
INSERT INTO "customer_account_receipt_decision"
  ("id", "detail_code", "position", "receipt_reference", "kind", "by_user_id", "by_name", "made_at", "reason", "version")
SELECT
  gen_random_uuid()::text,
  act."detail_code",
  row_number() OVER (PARTITION BY act."detail_code" ORDER BY act."version", act."receipt_reference") - 1,
  act."receipt_reference",
  act."kind",
  act."by_user_id",
  act."by_name",
  act."made_at",
  act."reason",
  act."version"
FROM (
  SELECT "detail_code", "receipt_reference", 'set-aside' AS "kind", "by_user_id", "by_name", "set_aside_at" AS "made_at", "reason", "version"
  FROM "customer_account_set_aside"
  UNION ALL
  SELECT "detail_code", "receipt_reference", 'to-sales', "brought_back_by_user_id", "brought_back_by_name", "brought_back_at", "brought_back_reason", "brought_back_version"
  FROM "customer_account_set_aside"
  WHERE "brought_back_at" IS NOT NULL
  UNION ALL
  (
    SELECT DISTINCT ON (used."detail_code", used."receipt_reference")
      used."detail_code", used."receipt_reference", 'to-sales', used."by_user_id", used."by_name", used."made_at",
      'پیش از راه‌اندازی دریافت پرداخت در فروش مصرف شده بود', used."version"
    FROM "customer_account_settlement" used
    WHERE used."kind" IN ('allocation', 'credit-move')
      AND used."receipt_reference" IS NOT NULL
      AND used."undone_at" IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "customer_account_set_aside" old
        WHERE old."detail_code" = used."detail_code" AND old."receipt_reference" = used."receipt_reference"
      )
    ORDER BY used."detail_code", used."receipt_reference", used."version", used."position"
  )
) act;
