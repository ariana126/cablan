-- Issue #142: a brand is no longer a property of a standard BOM but part of
-- its product's name. The standard BOM's brand is kept, renamed and nullable,
-- only for the one-time carry-over that follows (`brand_into_product_name`),
-- which moves it into the product's name and sets it to NULL; the test stack
-- writes it to stage data from before the carry-over. A daily BOM's copy of
-- the brand goes: the carry-over rewrites its product name snapshot, which
-- shows the brand from then on.
--
-- A rename, not Prisma's DROP + ADD: the stored brands are what the
-- carry-over reads.

-- AlterTable
ALTER TABLE "standard_bom" RENAME COLUMN "brand" TO "legacy_brand";
ALTER TABLE "standard_bom" ALTER COLUMN "legacy_brand" DROP NOT NULL;

-- AlterTable
ALTER TABLE "bom" DROP COLUMN "brand";
