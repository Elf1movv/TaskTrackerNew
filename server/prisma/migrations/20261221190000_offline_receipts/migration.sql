CREATE TABLE "OfflineReceipt" (
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "operationId" UUID NOT NULL,
  "digest" TEXT NOT NULL,
  "target" TEXT NOT NULL,
  "version" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId","operationId")
);
CREATE INDEX "OfflineReceipt_receivedAt_idx" ON "OfflineReceipt"("receivedAt");
CREATE INDEX "OfflineReceipt_userId_target_version_idx" ON "OfflineReceipt"("userId","target","version");
