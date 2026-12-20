CREATE TABLE "MoodEntry" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    "score" INTEGER NOT NULL CHECK ("score" BETWEEN 1 AND 5),
    "factors" TEXT[] NOT NULL,
    "comment" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX "MoodEntry_userId_recordedAt_idx" ON "MoodEntry"("userId", "recordedAt");
