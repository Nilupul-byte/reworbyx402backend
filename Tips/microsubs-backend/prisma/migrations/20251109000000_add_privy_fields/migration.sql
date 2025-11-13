-- AlterTable
ALTER TABLE "User" ADD COLUMN "privyUserId" TEXT,
ADD COLUMN "privyWalletAddress" TEXT,
ADD COLUMN "twitterId" TEXT,
ADD COLUMN "botEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "dailyTransactionLimit" TEXT DEFAULT '100000000000000000',
ADD COLUMN "maxTransactionAmount" TEXT DEFAULT '50000000000000000';

-- CreateIndex
CREATE UNIQUE INDEX "User_privyUserId_key" ON "User"("privyUserId");

-- CreateIndex
CREATE UNIQUE INDEX "User_twitterId_key" ON "User"("twitterId");
