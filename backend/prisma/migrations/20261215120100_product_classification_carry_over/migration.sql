-- Every product that exists leaves the old tree (issue #149, design rule 9):
-- it goes to the root, without a family, named by hand with its full name and
-- " *" after it, coded TMP-<n> — n counted in registration order (created_at,
-- then id). Every snapshot of its name and code follows, and every folder is
-- deleted. Ids stay; nothing is written to the audit log, and every
-- updated_at is left as it is.
--
-- One DO block, so all or nothing. Not idempotent, on purpose: run again it
-- marks every product with another " *". It must therefore run exactly once
-- outside the test stack, which re-runs this file through
-- POST /api/testing/products/classification-carry-over — on products that may
-- have a family by then, which they lose.
DO $$
BEGIN
  -- During a rollout the old instance still writes, and a deadlock with it
  -- would abort this migration, which then blocks every later boot. Its writes
  -- of the tree take the structure lock first (`ProductTreeLock`), so this
  -- waits for those under way. The others take no lock first, and hold MIs,
  -- daily BOMs or products in orders of their own: so every table written
  -- below is taken at once or not at all, holding none of them while waiting.
  PERFORM pg_advisory_xact_lock(2026112801, 0);
  LOOP
    BEGIN
      LOCK TABLE "product", "product_folder", "manufacturing_instruction",
                 "bom", "bom_order_mi_code" IN ACCESS EXCLUSIVE MODE NOWAIT;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;

  -- Products are named automatically or by hand from here on, and not by path.
  -- Here rather than with the schema, so that the old instance can go on
  -- registering products until this commits, even if it has to be retried. NOT
  -- VALID: the rows are renamed below, and checked by the next migration.
  ALTER TABLE "product" DROP CONSTRAINT "product_naming_check";
  ALTER TABLE "product" ADD CONSTRAINT "product_naming_check"
    CHECK ("naming" IN ('automatic', 'manual')) NOT VALID;

  DELETE FROM "product_attribute_value";

  -- Full names and codes are unique, checked at the end of the transaction.
  -- Full names stay unique with the mark — but products stored before the
  -- product tree have none: their names may be alike, or another's full name.
  -- All but the first of those carry their number too.
  WITH numbered AS (
    SELECT "id",
           COALESCE("full_name", "name") AS full_name,
           'TMP-' || row_number() OVER (ORDER BY "created_at", "id") AS code,
           row_number() OVER (
             PARTITION BY COALESCE("full_name", "name")
             ORDER BY "full_name" IS NULL, "created_at", "id"
           ) AS namesake
      FROM "product"
  ), marked AS (
    SELECT "id", code,
           full_name
             || CASE WHEN namesake > 1 THEN ' (' || code || ')' ELSE '' END
             || ' *' AS full_name
      FROM numbered
  )
  UPDATE "product" p
     SET "folder_id" = NULL,
         "family_id" = NULL,
         "naming" = 'manual',
         "name" = marked.full_name,
         "full_name" = marked.full_name,
         "code" = marked.code,
         "full_code" = marked.code
    FROM marked
   WHERE marked."id" = p."id";

  UPDATE "manufacturing_instruction" m
     SET "product_name" = p."full_name",
         "product_code" = p."full_code"
    FROM "product" p
   WHERE m."product_id" = p."id";

  UPDATE "bom" b
     SET "product_name" = p."full_name",
         "product_code" = p."full_code"
    FROM "manufacturing_instruction" m
    JOIN "product" p ON p."id" = m."product_id"
   WHERE b."manufacturing_instruction_id" = m."id";

  UPDATE "bom_order_mi_code" o
     SET "product_name" = p."full_name",
         "product_code" = p."full_code"
    FROM "product" p
   WHERE o."product_id" = p."id";

  DELETE FROM "product_folder";
END $$;
