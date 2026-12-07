-- AlterTable
ALTER TABLE "bom" ADD COLUMN     "manufacturing_instruction_id" TEXT,
ALTER COLUMN "standard_bom_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "bom_order_mi_code" ADD COLUMN     "manufacturing_instruction_id" TEXT;

-- AlterTable
ALTER TABLE "standard_bom" ADD COLUMN     "manufacturing_instruction_id" TEXT,
ADD COLUMN     "registration_sequence" SERIAL NOT NULL;

-- CreateTable
CREATE TABLE "manufacturing_instruction" (
    "id" TEXT NOT NULL,
    "mi_code" TEXT NOT NULL,
    "standard_length" DOUBLE PRECISION NOT NULL,
    "product_id" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "product_code" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "manufacturing_instruction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manufacturing_instruction_component" (
    "id" TEXT NOT NULL,
    "manufacturing_instruction_id" TEXT NOT NULL,
    "component_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "manufacturing_instruction_component_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manufacturing_instruction_material" (
    "id" TEXT NOT NULL,
    "manufacturing_instruction_component_id" TEXT NOT NULL,
    "material_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "manufacturing_instruction_material_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "manufacturing_instruction_mi_code_key" ON "manufacturing_instruction"("mi_code");

-- CreateIndex
CREATE INDEX "manufacturing_instruction_product_id_idx" ON "manufacturing_instruction"("product_id");

-- CreateIndex
CREATE INDEX "manufacturing_instruction_component_manufacturing_instructi_idx" ON "manufacturing_instruction_component"("manufacturing_instruction_id");

-- CreateIndex
CREATE INDEX "manufacturing_instruction_component_component_id_idx" ON "manufacturing_instruction_component"("component_id");

-- CreateIndex
CREATE INDEX "manufacturing_instruction_material_manufacturing_instructio_idx" ON "manufacturing_instruction_material"("manufacturing_instruction_component_id");

-- CreateIndex
CREATE INDEX "manufacturing_instruction_material_material_id_idx" ON "manufacturing_instruction_material"("material_id");

-- CreateIndex
CREATE INDEX "bom_manufacturing_instruction_id_standard_bom_id_idx" ON "bom"("manufacturing_instruction_id", "standard_bom_id");

-- CreateIndex
CREATE INDEX "standard_bom_manufacturing_instruction_id_created_at_regist_idx" ON "standard_bom"("manufacturing_instruction_id", "created_at", "registration_sequence");

-- AddForeignKey
ALTER TABLE "manufacturing_instruction_component" ADD CONSTRAINT "manufacturing_instruction_component_manufacturing_instruct_fkey" FOREIGN KEY ("manufacturing_instruction_id") REFERENCES "manufacturing_instruction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manufacturing_instruction_material" ADD CONSTRAINT "manufacturing_instruction_material_manufacturing_instructi_fkey" FOREIGN KEY ("manufacturing_instruction_component_id") REFERENCES "manufacturing_instruction_component"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "standard_bom" ADD CONSTRAINT "standard_bom_manufacturing_instruction_id_fkey" FOREIGN KEY ("manufacturing_instruction_id") REFERENCES "manufacturing_instruction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
