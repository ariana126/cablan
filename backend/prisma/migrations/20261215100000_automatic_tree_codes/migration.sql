-- Automatic codes in the product tree (issue #148): the system now gives
-- every folder and product a two-digit code, unique under its parent. Every
-- node that exists when this runs, whatever its code, takes tmp-<n> instead —
-- n counted once across the whole tree, folders and products together, in
-- registration order (created_at; a folder before a product, then id) —
-- until a person edits its code or moves it. Every product's full code, and
-- every snapshot of it (product_code), follows. Names are untouched; so are
-- the audit log, which is history, and every updated_at.
--
-- One DO block, so all or nothing. Not idempotent, on purpose: here a
-- two-digit code is a legacy code too, so a second run codes every node anew.
-- It must therefore run exactly once outside the test stack, which re-runs
-- this file through POST /api/testing/products/tree-code-backfill.
DO $$
BEGIN
  -- Nothing registers or edits a node between the statements below. During a
  -- rollout the old instance still serves edits, which first lock their
  -- products with SELECT ... FOR UPDATE (a ROW SHARE table lock) and write
  -- later. EXCLUSIVE conflicts with ROW SHARE, so this waits for such an edit
  -- to commit; SHARE ROW EXCLUSIVE does not, and the two could then deadlock,
  -- and a failed migration blocks every later boot. "product" comes first, as
  -- in a folder's edit or move, which locks the products below and only then
  -- writes the folder.
  LOCK TABLE "product", "product_folder" IN EXCLUSIVE MODE;

  -- The codes are unique under a parent at once, row by row, so a node taking
  -- tmp-1 while another still holds it would clash. Each first takes a
  -- placeholder holding its number, unique by its id: #<n>#<id>.
  WITH numbered AS (
    SELECT node."id", node."kind",
           row_number() OVER (
             ORDER BY node."created_at", node."kind", node."id"
           ) AS n
      FROM (
        SELECT "id", 'folder' AS "kind", "created_at" FROM "product_folder"
        UNION ALL
        SELECT "id", 'product' AS "kind", "created_at" FROM "product"
      ) node
  ), folders AS (
    UPDATE "product_folder" f
       SET "code" = '#' || numbered.n || '#' || f."id"
      FROM numbered
     WHERE numbered."kind" = 'folder' AND numbered."id" = f."id"
  )
  UPDATE "product" p
     SET "code" = '#' || numbered.n || '#' || p."id",
         -- Only a product stored before the product tree has none: its name
         -- at the root.
         "full_name" = COALESCE(p."full_name", p."name")
    FROM numbered
   WHERE numbered."kind" = 'product' AND numbered."id" = p."id";

  UPDATE "product_folder" SET "code" = 'tmp-' || split_part("code", '#', 2);

  -- The full code: the codes along the product's path, joined by "/". Its
  -- unique is deferred to the end of the transaction.
  WITH RECURSIVE path AS (
    SELECT "id", "code" AS full_code
      FROM "product_folder"
     WHERE "parent_id" IS NULL
    UNION ALL
    SELECT f."id", path.full_code || '/' || f."code"
      FROM "product_folder" f
      JOIN path ON f."parent_id" = path."id"
  )
  UPDATE "product" p
     SET "code" = 'tmp-' || split_part(p."code", '#', 2),
         "full_code" = COALESCE(
           (SELECT path.full_code || '/' FROM path WHERE path."id" = p."folder_id"),
           ''
         ) || 'tmp-' || split_part(p."code", '#', 2);

  UPDATE "manufacturing_instruction" m
     SET "product_code" = p."full_code"
    FROM "product" p
   WHERE m."product_id" = p."id";

  UPDATE "bom" b
     SET "product_code" = p."full_code"
    FROM "manufacturing_instruction" m
    JOIN "product" p ON p."id" = m."product_id"
   WHERE b."manufacturing_instruction_id" = m."id";

  UPDATE "bom_order_mi_code" o
     SET "product_code" = p."full_code"
    FROM "product" p
   WHERE o."product_id" = p."id";
END $$;
