/*
  Warnings:

  - Added the required column `stripePriceId` to the `subscriptions` table without a default value. This is not possible if the table is not empty.

*/

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "stripePriceId" TEXT NOT NULL;
