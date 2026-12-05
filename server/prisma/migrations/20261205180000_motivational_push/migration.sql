ALTER TABLE "user"
ADD COLUMN "notifyHabits" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "notifyReturn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "notificationActivityAt" TIMESTAMP(3),
ADD COLUMN "returnPromptForActivityAt" TIMESTAMP(3);
