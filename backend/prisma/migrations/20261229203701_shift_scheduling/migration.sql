-- CreateTable
CREATE TABLE "shift_program" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "cycle_days" INTEGER NOT NULL,
    "days" JSONB NOT NULL,
    "sequence" SERIAL NOT NULL,

    CONSTRAINT "shift_program_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_day_correction" (
    "id" TEXT NOT NULL,
    "day_starts_at" TIMESTAMPTZ(3) NOT NULL,
    "day_ends_at" TIMESTAMPTZ(3) NOT NULL,
    "day" TEXT NOT NULL,
    "shifts" JSONB NOT NULL,

    CONSTRAINT "shift_day_correction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shift_day_correction_day_starts_at_key" ON "shift_day_correction"("day_starts_at");
