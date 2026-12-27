/*
  Warnings:

  - The `plan` column on the `users` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - Changed the type of `purpose` on the `otps` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- CreateEnum
CREATE TYPE "Plan" AS ENUM ('FREE', 'PRO', 'MAX');

-- CreateEnum
CREATE TYPE "Purpose" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET');

-- AlterTable
ALTER TABLE "otps" DROP COLUMN "purpose",
ADD COLUMN     "purpose" "Purpose" NOT NULL;

-- AlterTable
ALTER TABLE "users" DROP COLUMN "plan",
ADD COLUMN     "plan" "Plan" NOT NULL DEFAULT 'FREE';

-- DropEnum
DROP TYPE "OtpPurpose";

-- DropEnum
DROP TYPE "UserPlan";

-- CreateIndex
CREATE UNIQUE INDEX "otps_userId_purpose_key" ON "otps"("userId", "purpose");
