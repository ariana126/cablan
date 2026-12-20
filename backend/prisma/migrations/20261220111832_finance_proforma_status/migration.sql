-- CreateTable
CREATE TABLE "proforma_status" (
    "reference" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "approval_date" DATE,
    "status_before_closing" TEXT,
    "version" INTEGER NOT NULL,

    CONSTRAINT "proforma_status_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "proforma_status_move" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "move" TEXT NOT NULL,
    "from_status" TEXT NOT NULL,
    "to_status" TEXT NOT NULL,
    "by_user_id" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "reason" TEXT,
    "approval_date" DATE,

    CONSTRAINT "proforma_status_move_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "proforma_status_move_reference_position_key" ON "proforma_status_move"("reference", "position");

-- AddForeignKey
ALTER TABLE "proforma_status_move" ADD CONSTRAINT "proforma_status_move_reference_fkey" FOREIGN KEY ("reference") REFERENCES "proforma_status"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;
