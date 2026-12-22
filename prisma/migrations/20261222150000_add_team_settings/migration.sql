-- CreateTable
CREATE TABLE "TeamSettings" (
    "id" TEXT NOT NULL,
    "daysOff" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "TeamSettings_pkey" PRIMARY KEY ("id")
);
