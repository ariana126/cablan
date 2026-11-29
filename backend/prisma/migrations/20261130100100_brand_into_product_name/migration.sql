-- Issue #142's carry-over: each standard BOM's brand moves to the end of its
-- product's name, and a product with several brands becomes one product per
-- brand. For every product P in the tree (code set) with standard BOMs whose
-- legacy_brand is set:
--
-- - The brands are trimmed and grouped exactly — «legrand» and «LEGRAND» are
--   two groups — and the groups ordered by their first standard BOM
--   (created_at, then id). Trimmed as JavaScript's trim() trims, which the old
--   Brand and TreeNodeName apply: every Unicode white space (a no-break space
--   or an ideographic space too), never a zero-width non-joiner. P's own name
--   is trimmed the same way before the brand is added. A brand that is all
--   white space is no brand: its legacy_brand is cleared and nothing else
--   changes for it.
-- - One group: P is renamed «P.name brand», keeping its id, code and folder.
-- - Several groups: the first keeps P's row (renamed); each later one gets a
--   new product in P's folder with a copy of P's composition, positions
--   included. Every product of the split is coded TMP-B<n>, P included, n
--   continuing after the highest TMP-B<n> in use, in product order
--   (created_at, then id), then group order.
-- - A name gets « *» when its group differs from another of P's only in case,
--   and « *» again while another product or folder under the same parent — or
--   any product, by full name — holds it. That other record is left as it is.
-- - full_name / full_code are recomputed as the product tree computes them:
--   the folder path's names joined by one space, its codes by «/», then the
--   product's own.
-- - The group's standard BOMs are re-pointed at its product, take its full
--   name and code, and their legacy_brand becomes NULL. Then every snapshot
--   of a standard BOM of an affected product follows: bom.product_name /
--   product_code and bom_order_mi_code.product_id / product_name /
--   product_code, by standard_bom_id.
--
-- Nothing is deleted or merged, no updated_at is touched, and no audit entry
-- is written; a daily BOM's review, weights and history stay. A product not
-- yet carried over into the tree (code NULL) is left for a later run, after
-- the product tree's own carry-over. Products without a legacy-branded
-- standard BOM are left unchanged.
--
-- One idempotent DO block: a second run finds no legacy_brand and changes
-- nothing. The test stack re-runs this SQL through
-- POST /api/testing/products/brand-backfill, read from this file.
DO $$
DECLARE
  next_tmp      integer;
  affected      text[] := ARRAY[]::text[];
  legacy        record;
  grp           record;
  group_count   integer;
  target_id     text;
  target_code   text;
  path_name     text;
  path_code     text;
  candidate     text;
  component_row record;
  new_component text;
  -- Leading or trailing white space as JavaScript's String.prototype.trim()
  -- sees it: U+0009-U+000D, U+0020, U+00A0, U+1680, U+2000-U+200A, U+2028,
  -- U+2029, U+202F, U+205F, U+3000 and U+FEFF.
  js_trim CONSTANT text :=
    '^[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+|[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+$';
BEGIN
  UPDATE "standard_bom"
     SET "legacy_brand" = NULL
   WHERE "legacy_brand" IS NOT NULL
     AND regexp_replace("legacy_brand", js_trim, '', 'g') = '';

  SELECT COALESCE(MAX(substring("code" FROM '^TMP-B([0-9]+)$')::integer), 0)
    INTO next_tmp
    FROM (
      SELECT "code" FROM "product" WHERE "code" ~ '^TMP-B[0-9]+$'
      UNION ALL
      SELECT "code" FROM "product_folder" WHERE "code" ~ '^TMP-B[0-9]+$'
    ) taken;

  FOR legacy IN
    SELECT p."id", p."name", p."code", p."folder_id"
      FROM "product" p
     WHERE p."code" IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM "standard_bom" s
          WHERE s."product_id" = p."id" AND s."legacy_brand" IS NOT NULL
       )
     ORDER BY p."created_at", p."id"
  LOOP
    -- The folder's full name and code, root first (NULL at the root).
    WITH RECURSIVE path AS (
      SELECT f."id", f."parent_id", f."name", f."code", 1 AS depth
        FROM "product_folder" f
       WHERE f."id" = legacy."folder_id"
      UNION ALL
      SELECT f."id", f."parent_id", f."name", f."code", path.depth + 1
        FROM "product_folder" f
        JOIN path ON f."id" = path."parent_id"
    )
    SELECT string_agg(path."name", ' ' ORDER BY path.depth DESC),
           string_agg(path."code", '/' ORDER BY path.depth DESC)
      INTO path_name, path_code
      FROM path;

    SELECT count(DISTINCT regexp_replace(s."legacy_brand", js_trim, '', 'g'))
      INTO group_count
      FROM "standard_bom" s
     WHERE s."product_id" = legacy."id" AND s."legacy_brand" IS NOT NULL;

    FOR grp IN
      WITH firsts AS (
        SELECT DISTINCT ON (regexp_replace(s."legacy_brand", js_trim, '', 'g'))
               regexp_replace(s."legacy_brand", js_trim, '', 'g') AS brand,
               s."created_at", s."id"
          FROM "standard_bom" s
         WHERE s."product_id" = legacy."id" AND s."legacy_brand" IS NOT NULL
         ORDER BY regexp_replace(s."legacy_brand", js_trim, '', 'g'),
                  s."created_at", s."id"
      )
      SELECT g.brand,
             row_number() OVER (ORDER BY g."created_at", g."id") AS position,
             EXISTS (
               SELECT 1 FROM firsts other
                WHERE other.brand <> g.brand
                  AND lower(other.brand) = lower(g.brand)
             ) AS case_clash
        FROM firsts g
       ORDER BY g."created_at", g."id"
    LOOP
      target_id := CASE WHEN grp.position = 1 THEN legacy."id"
                        ELSE gen_random_uuid()::text END;
      IF group_count > 1 THEN
        next_tmp := next_tmp + 1;
        target_code := 'TMP-B' || next_tmp;
      ELSE
        target_code := legacy."code";
      END IF;

      candidate := regexp_replace(legacy."name", js_trim, '', 'g')
                   || ' ' || grp.brand;
      IF grp.case_clash THEN
        candidate := candidate || ' *';
      END IF;
      WHILE EXISTS (
        SELECT 1 FROM "product" q
         WHERE q."id" <> target_id
           AND (
             (q."folder_id" IS NOT DISTINCT FROM legacy."folder_id"
              AND q."name" = candidate)
             OR q."full_name" = CASE WHEN path_name IS NULL THEN candidate
                                     ELSE path_name || ' ' || candidate END
           )
      ) OR EXISTS (
        SELECT 1 FROM "product_folder" f
         WHERE f."parent_id" IS NOT DISTINCT FROM legacy."folder_id"
           AND f."name" = candidate
      ) LOOP
        candidate := candidate || ' *';
      END LOOP;

      IF grp.position = 1 THEN
        UPDATE "product"
           SET "name" = candidate,
               "code" = target_code,
               "full_name" = CASE WHEN path_name IS NULL THEN candidate
                                  ELSE path_name || ' ' || candidate END,
               "full_code" = CASE WHEN path_code IS NULL THEN target_code
                                  ELSE path_code || '/' || target_code END
         WHERE "id" = legacy."id";
      ELSE
        INSERT INTO "product"
               ("id", "name", "folder_id", "code", "full_name", "full_code",
                "created_at", "updated_at")
        VALUES (target_id, candidate, legacy."folder_id", target_code,
                CASE WHEN path_name IS NULL THEN candidate
                     ELSE path_name || ' ' || candidate END,
                CASE WHEN path_code IS NULL THEN target_code
                     ELSE path_code || '/' || target_code END,
                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
        FOR component_row IN
          SELECT c."id", c."component_id", c."name", c."position"
            FROM "product_component" c
           WHERE c."product_id" = legacy."id"
           ORDER BY c."position", c."id"
        LOOP
          new_component := gen_random_uuid()::text;
          INSERT INTO "product_component"
                 ("id", "product_id", "component_id", "name", "position")
          VALUES (new_component, target_id, component_row."component_id",
                  component_row."name", component_row."position");
          INSERT INTO "product_material"
                 ("id", "product_component_id", "material_id", "name",
                  "position")
          SELECT gen_random_uuid()::text, new_component, m."material_id",
                 m."name", m."position"
            FROM "product_material" m
           WHERE m."product_component_id" = component_row."id"
           ORDER BY m."position", m."id";
        END LOOP;
      END IF;

      UPDATE "standard_bom"
         SET "product_id" = target_id,
             "legacy_brand" = NULL
       WHERE "product_id" = legacy."id"
         AND "legacy_brand" IS NOT NULL
         AND regexp_replace("legacy_brand", js_trim, '', 'g') = grp.brand;

      affected := affected || target_id;
    END LOOP;
  END LOOP;

  UPDATE "standard_bom" s
     SET "product_name" = p."full_name",
         "product_code" = p."full_code"
    FROM "product" p
   WHERE s."product_id" = p."id"
     AND p."id" = ANY (affected);

  UPDATE "bom" b
     SET "product_name" = s."product_name",
         "product_code" = s."product_code"
    FROM "standard_bom" s
   WHERE b."standard_bom_id" = s."id"
     AND s."product_id" = ANY (affected);

  UPDATE "bom_order_mi_code" o
     SET "product_id" = s."product_id",
         "product_name" = s."product_name",
         "product_code" = s."product_code"
    FROM "standard_bom" s
   WHERE o."standard_bom_id" = s."id"
     AND s."product_id" = ANY (affected);
END $$;
