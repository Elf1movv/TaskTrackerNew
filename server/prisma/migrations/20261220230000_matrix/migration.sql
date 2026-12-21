CREATE TABLE "MatrixEntry" (
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "taskId" TEXT REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "goalId" TEXT REFERENCES "Goal"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "zone" INTEGER NOT NULL CHECK ("zone" BETWEEN 0 AND 4),
  "version" TEXT NOT NULL,
  PRIMARY KEY ("userId", "kind", "id"),
  CHECK (
    ("kind" = 'task' AND "taskId" IS NOT NULL AND "taskId" = "id" AND "goalId" IS NULL)
    OR ("kind" IN ('goal','subgoal','milestone') AND "goalId" IS NOT NULL AND "taskId" IS NULL
      AND ("kind" <> 'goal' OR "goalId" = "id"))
  )
);
CREATE INDEX "MatrixEntry_taskId_idx" ON "MatrixEntry"("taskId");
CREATE INDEX "MatrixEntry_goalId_idx" ON "MatrixEntry"("goalId");
