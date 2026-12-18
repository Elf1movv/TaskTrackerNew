CREATE TABLE "PomodoroState" (
    "userId" TEXT PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "version" INTEGER NOT NULL DEFAULT 0,
    "data" JSONB NOT NULL
);
CREATE TABLE "PomodoroSession" (
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "elapsed" INTEGER NOT NULL,
    "planned" INTEGER NOT NULL,
    PRIMARY KEY ("userId", "id"),
    CHECK ("planned" BETWEEN 60000 AND 10800000 AND "elapsed" BETWEEN 1 AND "planned")
);
CREATE INDEX "PomodoroSession_userId_day_idx" ON "PomodoroSession"("userId", "day");
