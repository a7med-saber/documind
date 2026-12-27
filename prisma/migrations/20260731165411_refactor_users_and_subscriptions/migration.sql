/*
  Warnings:

  - You are about to drop the column `plan` on the `subscriptions` table. All the data in the column will be lost.
  - Made the column `stripeCustomerId` on table `subscriptions` required. This step will fail if there are existing NULL values in that column.
  - Made the column `stripeSubscriptionId` on table `subscriptions` required. This step will fail if there are existing NULL values in that column.
  - Made the column `currentPeriodEnd` on table `subscriptions` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "UserPlan" AS ENUM ('FREE', 'PRO', 'MAX');

-- AlterTable
ALTER TABLE "subscriptions" DROP COLUMN "plan",
ALTER COLUMN "stripeCustomerId" SET NOT NULL,
ALTER COLUMN "stripeSubscriptionId" SET NOT NULL,
ALTER COLUMN "status" DROP DEFAULT,
ALTER COLUMN "currentPeriodEnd" SET NOT NULL;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "credits" INTEGER NOT NULL DEFAULT 10000,
ADD COLUMN     "plan" "UserPlan" NOT NULL DEFAULT 'FREE';

-- DropEnum
DROP TYPE "SubscriptionPlan";
