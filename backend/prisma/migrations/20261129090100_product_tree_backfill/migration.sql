-- The product tree's carry-over (R16): every product without a code — every
-- product stored before the tree — moves to the root with its name and the
-- code TMP-<n>, n continuing after the highest TMP- code already taken, in
-- registration order (created_at, then id). Names are trimmed first, as
-- ProductName trims them, so «X» and «X » are one name. A name another
-- product already holds gets " (k)" — the first free k from 2 — on its name
-- and full name; the first product of a name keeps it. Then each snapshot taken before the
-- tree (product_code NULL) takes its product's full name and full code.
--
-- One idempotent DO block: a second run finds no product without a code and
-- no snapshot without one, and changes nothing. The test stack re-runs this
-- SQL through POST /api/testing/products/tree-backfill, read from this file.
DO $$
DECLARE
  next_tmp  integer;
  legacy    record;
  own       text;
  candidate text;
  k         integer;
BEGIN
  SELECT COALESCE(MAX(substring("code" FROM '^TMP-([0-9]+)$')::integer), 0)
    INTO next_tmp
    FROM "product"
   WHERE "code" ~ '^TMP-[0-9]+$';

  FOR legacy IN
    SELECT "id", "name" FROM "product"
     WHERE "code" IS NULL
     ORDER BY "created_at", "id"
  LOOP
    next_tmp := next_tmp + 1;
    own := btrim(legacy."name");
    candidate := own;
    k := 1;
    -- Its own name is taken only by a product already in the tree (carried
    -- over, or registered since); a suffixed name by any product holding it,
    -- one still waiting its turn included.
    WHILE EXISTS (
      SELECT 1 FROM "product" p
       WHERE p."id" <> legacy."id"
         AND (
           p."full_name" = candidate
           OR (p."folder_id" IS NULL AND btrim(p."name") = candidate
               AND (p."code" IS NOT NULL OR candidate <> own))
         )
    ) LOOP
      k := k + 1;
      candidate := own || ' (' || k || ')';
    END LOOP;

    UPDATE "product"
       SET "code" = 'TMP-' || next_tmp,
           "folder_id" = NULL,
           "name" = candidate,
           "full_name" = candidate,
           "full_code" = 'TMP-' || next_tmp
     WHERE "id" = legacy."id";
  END LOOP;

  UPDATE "standard_bom" s
     SET "product_name" = p."full_name",
         "product_code" = p."full_code"
    FROM "product" p
   WHERE s."product_id" = p."id"
     AND s."product_code" IS NULL
     AND p."full_code" IS NOT NULL;

  UPDATE "bom" b
     SET "product_name" = s."product_name",
         "product_code" = s."product_code"
    FROM "standard_bom" s
   WHERE b."standard_bom_id" = s."id"
     AND b."product_code" IS NULL
     AND s."product_code" IS NOT NULL;

  UPDATE "bom_order_mi_code" o
     SET "product_name" = p."full_name",
         "product_code" = p."full_code"
    FROM "product" p
   WHERE o."product_id" = p."id"
     AND o."product_code" IS NULL
     AND p."full_code" IS NOT NULL;
END $$;
