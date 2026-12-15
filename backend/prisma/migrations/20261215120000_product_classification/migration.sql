-- Attribute-based product classification (issue #149, design
-- docs/superpowers/specs/2026-12-15-product-classification-design.md).
-- Drafted by `prisma migrate diff`, then amended at creation: the folders'
-- deferrable uniques are what Prisma's DSL cannot
-- express (see the notes in prisma/schema/products.prisma). The products that
-- exist are carried over by the next migration.

-- Hand-added. During a rollout the old instance still writes, and a deadlock
-- with it would abort this migration, which then blocks every later boot. Its
-- writes of the tree take the structure lock (`ProductTreeLock`) before they
-- read anything, so this waits for those under way; then both tables at once,
-- before any of the changes below takes one of them alone.
SELECT pg_advisory_xact_lock(2026112801, 0);
LOCK TABLE "product", "product_folder" IN ACCESS EXCLUSIVE MODE;

-- AlterTable
ALTER TABLE "product" ADD COLUMN     "family_id" TEXT,
ALTER COLUMN "naming" SET DEFAULT 'manual';

-- CreateTable
CREATE TABLE "product_attribute" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "product_attribute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_attribute_option" (
    "id" TEXT NOT NULL,
    "attribute_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "product_attribute_option_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_family" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "product_family_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_family_attribute" (
    "family_id" TEXT NOT NULL,
    "attribute_id" TEXT NOT NULL,
    "tree_position" INTEGER NOT NULL,
    "name_position" INTEGER NOT NULL,

    CONSTRAINT "product_family_attribute_pkey" PRIMARY KEY ("family_id","attribute_id")
);

-- CreateTable
CREATE TABLE "product_family_allowed_list" (
    "id" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "attribute_id" TEXT NOT NULL,
    "branch" TEXT[],
    "position" INTEGER NOT NULL,

    CONSTRAINT "product_family_allowed_list_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_family_allowed_value" (
    "list_id" TEXT NOT NULL,
    "value_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "show_in_name" BOOLEAN NOT NULL,

    CONSTRAINT "product_family_allowed_value_pkey" PRIMARY KEY ("list_id","value_id")
);

-- CreateTable
CREATE TABLE "product_attribute_value" (
    "product_id" TEXT NOT NULL,
    "attribute_id" TEXT NOT NULL,
    "value_id" TEXT NOT NULL,

    CONSTRAINT "product_attribute_value_pkey" PRIMARY KEY ("product_id","attribute_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_attribute_name_key" ON "product_attribute"("name");

-- CreateIndex
CREATE UNIQUE INDEX "product_attribute_option_attribute_id_name_key" ON "product_attribute_option"("attribute_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "product_family_name_key" ON "product_family"("name");

-- CreateIndex
CREATE INDEX "product_family_attribute_attribute_id_idx" ON "product_family_attribute"("attribute_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_family_allowed_list_family_id_attribute_id_branch_key" ON "product_family_allowed_list"("family_id", "attribute_id", "branch");

-- CreateIndex
CREATE INDEX "product_family_allowed_value_value_id_idx" ON "product_family_allowed_value"("value_id");

-- CreateIndex
CREATE INDEX "product_attribute_value_attribute_id_value_id_idx" ON "product_attribute_value"("attribute_id", "value_id");

-- CreateIndex
CREATE INDEX "product_attribute_value_value_id_idx" ON "product_attribute_value"("value_id");

-- CreateIndex
CREATE INDEX "product_family_id_idx" ON "product"("family_id");

-- AddForeignKey
ALTER TABLE "product_attribute_option" ADD CONSTRAINT "product_attribute_option_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "product_attribute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_family_attribute" ADD CONSTRAINT "product_family_attribute_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "product_family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_family_attribute" ADD CONSTRAINT "product_family_attribute_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "product_attribute"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_family_allowed_list" ADD CONSTRAINT "product_family_allowed_list_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "product_family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_family_allowed_value" ADD CONSTRAINT "product_family_allowed_value_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "product_family_allowed_list"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_family_allowed_value" ADD CONSTRAINT "product_family_allowed_value_value_id_fkey" FOREIGN KEY ("value_id") REFERENCES "product_attribute_option"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_attribute_value" ADD CONSTRAINT "product_attribute_value_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_attribute_value" ADD CONSTRAINT "product_attribute_value_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "product_attribute"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_attribute_value" ADD CONSTRAINT "product_attribute_value_value_id_fkey" FOREIGN KEY ("value_id") REFERENCES "product_attribute_option"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "product_family"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-added. A family put in another tree order gets its new folders while
-- its old ones, which may have the same names and codes, still stand: the
-- folders' uniques are checked at commit. Still NULLS NOT DISTINCT, for the
-- root.
DROP INDEX "product_folder_parent_id_name_key";
DROP INDEX "product_folder_parent_id_code_key";
ALTER TABLE "product_folder" ADD CONSTRAINT "product_folder_parent_id_name_key" UNIQUE NULLS NOT DISTINCT ("parent_id", "name") DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "product_folder" ADD CONSTRAINT "product_folder_parent_id_code_key" UNIQUE NULLS NOT DISTINCT ("parent_id", "code") DEFERRABLE INITIALLY DEFERRED;

-- Hand-added. Both checked at once, so products trading places under a new
-- tree order would clash halfway, and neither is needed: a product's name is
-- empty or its full name, and one code twice in a folder is one full code
-- twice — full names and full codes have uniques of their own, deferred.
DROP INDEX "product_folder_id_name_key";
DROP INDEX "product_folder_id_code_key";
