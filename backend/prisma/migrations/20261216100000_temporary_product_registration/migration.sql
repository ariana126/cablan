-- The switch that lets products be registered by their full name alone (issue
-- #152, design docs/superpowers/specs/2026-12-16-temporary-product-registration-design.md),
-- and the last TMP-<n> number given. Drafted by `prisma migrate diff`; the
-- seed below it is hand-added at creation.

-- CreateTable
CREATE TABLE "temporary_product_registration" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "last_number" INTEGER NOT NULL,

    CONSTRAINT "temporary_product_registration_pkey" PRIMARY KEY ("id")
);


-- The one row: off, until the System Admin switches it on, at the highest
-- TMP-<n> a product or folder has or ever had by the audit log, so that a
-- number freed before this release isn't given again either. 0 when there is
-- none, an empty database included.
--
-- During a rollout the old instance still writes. This takes no lock and
-- waits for none of its writes, so it can't deadlock with one. It reads
-- everything in one statement, hence on one snapshot: a product deleted or
-- coded anew meanwhile is seen with its code, or with the audit entry
-- committed with that change. After this the number is kept here, and the old
-- instance gives no TMP-<n>.
--
-- `substring` gives NULL for what isn't TMP-<n> (TMP-B<n> and tmp-<n>
-- included), so no such code reaches the cast, whatever order Postgres works
-- in. A code typed by hand long ago may hold any number: one of over nine
-- digits is ignored, as `TreeNodeCode.temporaryNumber()` does, since it
-- wouldn't fit the column.
INSERT INTO "temporary_product_registration" ("id", "enabled", "last_number")
SELECT 'temporary-product-registration',
       false,
       COALESCE(MAX(substring(used."code" FROM '^TMP-([1-9][0-9]{0,8})$')::integer), 0)
  FROM (
    SELECT "code" FROM "product"
    UNION ALL
    SELECT "code" FROM "product_folder"
    UNION ALL
    SELECT unnest(ARRAY[line."previous_value", line."new_value"])
      FROM "audit_log_entry_change" line
      JOIN "audit_log_entry" entry ON entry."id" = line."audit_log_entry_id"
     WHERE line."field" = 'code'
       AND entry."record_type" IN ('Product', 'ProductFolder')
  ) used;
