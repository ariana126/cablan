-- No product is named by path any more: the carry-over before this one named
-- each by hand. Of its own, since a table with checks still waiting for the
-- carry-over's commit can't be altered in the same transaction.
ALTER TABLE "product" VALIDATE CONSTRAINT "product_naming_check";
