-- CreateEnum
CREATE TYPE "QcExecutionResult" AS ENUM ('ok', 'issue');

-- AlterTable
ALTER TABLE "qc_execution" ADD COLUMN     "result" "QcExecutionResult" NOT NULL DEFAULT 'ok';
