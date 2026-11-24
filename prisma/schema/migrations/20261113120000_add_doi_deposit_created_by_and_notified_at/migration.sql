-- AlterTable
ALTER TABLE "DoiDeposit" ADD COLUMN "created_by_id" TEXT,
ADD COLUMN "notified_at" TEXT;

-- AddForeignKey
ALTER TABLE "DoiDeposit" ADD CONSTRAINT "DoiDeposit_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
