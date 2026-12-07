/*
  Warnings:

  - You are about to drop the column `standard_bom_id` on the `bom_order_mi_code` table. All the data in the column will be lost.
  - You are about to drop the column `legacy_brand` on the `standard_bom` table. All the data in the column will be lost.
  - You are about to drop the column `mi_code` on the `standard_bom` table. All the data in the column will be lost.
  - You are about to drop the column `product_code` on the `standard_bom` table. All the data in the column will be lost.
  - You are about to drop the column `product_id` on the `standard_bom` table. All the data in the column will be lost.
  - You are about to drop the column `product_name` on the `standard_bom` table. All the data in the column will be lost.
  - You are about to drop the column `standard_length` on the `standard_bom` table. All the data in the column will be lost.
  - You are about to drop the `product_component` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `product_material` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[order_id,manufacturing_instruction_id]` on the table `bom_order_mi_code` will be added. If there are existing duplicate values, this will fail.
  - Made the column `manufacturing_instruction_id` on table `bom` required. This step will fail if there are existing NULL values in that column.
  - Made the column `manufacturing_instruction_id` on table `bom_order_mi_code` required. This step will fail if there are existing NULL values in that column.
  - Made the column `manufacturing_instruction_id` on table `standard_bom` required. This step will fail if there are existing NULL values in that column.


  Amended at creation: Prisma drafted `bom.standard_bom_mi_code` -> `mi_code`
  as a DROP COLUMN plus an ADD COLUMN, which would discard every daily BOM's
  MI code; it is a RENAME COLUMN. The NOT NULLs hold once the carry-over
  (20261207012618_manufacturing_instruction_carry_over) has run, which
  stops rather than leave a row without its MI.
*/
-- DropForeignKey
ALTER TABLE "product_component" DROP CONSTRAINT "product_component_product_id_fkey";

-- DropForeignKey
ALTER TABLE "product_material" DROP CONSTRAINT "product_material_product_component_id_fkey";

-- DropIndex
DROP INDEX "bom_order_mi_code_order_id_standard_bom_id_key";

-- DropIndex
DROP INDEX "bom_order_mi_code_standard_bom_id_idx";

-- DropIndex
DROP INDEX "standard_bom_mi_code_key";

-- AlterTable
ALTER TABLE "bom" RENAME COLUMN "standard_bom_mi_code" TO "mi_code";
ALTER TABLE "bom" ALTER COLUMN "manufacturing_instruction_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "bom_order_mi_code" DROP COLUMN "standard_bom_id",
ALTER COLUMN "manufacturing_instruction_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "standard_bom" DROP COLUMN "legacy_brand",
DROP COLUMN "mi_code",
DROP COLUMN "product_code",
DROP COLUMN "product_id",
DROP COLUMN "product_name",
DROP COLUMN "standard_length",
ALTER COLUMN "manufacturing_instruction_id" SET NOT NULL;

-- DropTable
DROP TABLE "product_component";

-- DropTable
DROP TABLE "product_material";

-- CreateIndex
CREATE INDEX "bom_order_mi_code_manufacturing_instruction_id_idx" ON "bom_order_mi_code"("manufacturing_instruction_id");

-- CreateIndex
CREATE UNIQUE INDEX "bom_order_mi_code_order_id_manufacturing_instruction_id_key" ON "bom_order_mi_code"("order_id", "manufacturing_instruction_id");
