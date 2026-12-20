CREATE TABLE "SleepGoal" (
    "userId" TEXT PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "goalMinutes" INTEGER CHECK ("goalMinutes" BETWEEN 1 AND 1440)
);

CREATE TABLE "SleepEntry" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) CHECK ("endAt" > "startAt"),
    "startZone" TEXT NOT NULL,
    "endZone" TEXT NOT NULL,
    "kind" TEXT NOT NULL CHECK ("kind" IN ('main','nap')),
    "quality" INTEGER CHECK ("quality" BETWEEN 1 AND 5),
    "comment" TEXT NOT NULL,
    "goalMinutes" INTEGER CHECK ("goalMinutes" BETWEEN 1 AND 1440),
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX "SleepEntry_userId_startAt_idx" ON "SleepEntry"("userId", "startAt");
CREATE UNIQUE INDEX "SleepEntry_open" ON "SleepEntry"("userId") WHERE "endAt" IS NULL;
