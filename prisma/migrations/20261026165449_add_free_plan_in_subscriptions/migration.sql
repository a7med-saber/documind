-- AlterEnum
ALTER TYPE "Plan" ADD VALUE 'FREE';

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "currentPeriodStart" TIMESTAMP(3),
ALTER COLUMN "stripeSubscriptionId" DROP NOT NULL,
ALTER COLUMN "status" SET DEFAULT 'ACTIVE',
ALTER COLUMN "currentPeriodEnd" DROP NOT NULL,
ALTER COLUMN "plan" SET DEFAULT 'FREE',
ALTER COLUMN "stripePriceId" DROP NOT NULL;
