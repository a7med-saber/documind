-- AlterTable: drop users.plan first, frees the enum
ALTER TABLE "users" DROP COLUMN "plan";

-- AlterEnum: now safe, no column references "Plan" anymore
BEGIN;
CREATE TYPE "Plan_new" AS ENUM ('PRO', 'MAX');
ALTER TYPE "Plan" RENAME TO "Plan_old";
ALTER TYPE "Plan_new" RENAME TO "Plan";
DROP TYPE "public"."Plan_old";
COMMIT;

-- DropIndex
DROP INDEX "subscriptions_stripeCustomerId_key";

-- AlterTable: subscriptions gets plan (using the new, already-updated type), drops stripeCustomerId
ALTER TABLE "subscriptions" DROP COLUMN "stripeCustomerId",
ADD COLUMN     "plan" "Plan" NOT NULL;

-- AlterTable: users gets stripeCustomerId
ALTER TABLE "users" ADD COLUMN     "stripeCustomerId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_stripeCustomerId_key" ON "users"("stripeCustomerId");
