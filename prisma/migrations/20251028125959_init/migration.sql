-- CreateTable
CREATE TABLE "ResearchIdea" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "originalIdea" TEXT NOT NULL,
    "fact" TEXT,
    "domain" TEXT,
    "motivation" TEXT,
    "problemStatement" TEXT,
    "literatureSurvey" TEXT,
    "blockDiagram" TEXT,
    "proposedSolution" TEXT,
    "paperStructure" TEXT,
    "userId" TEXT,
    "apiKeyUsed" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchIdea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentDataset" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "fact" TEXT NOT NULL,
    "motivation" TEXT NOT NULL,
    "problemStatement" TEXT NOT NULL,
    "literatureSurvey" TEXT NOT NULL,
    "blockDiagram" TEXT NOT NULL,
    "proposedSolution" TEXT NOT NULL,
    "paperStructure" TEXT NOT NULL,
    "studentLevel" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "tags" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentDataset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKeyConfig" (
    "id" TEXT NOT NULL,
    "isAdminKey" BOOLEAN NOT NULL DEFAULT true,
    "adminKey" TEXT,
    "userKey" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiKeyConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResearchIdea_userId_idx" ON "ResearchIdea"("userId");

-- CreateIndex
CREATE INDEX "ResearchIdea_createdAt_idx" ON "ResearchIdea"("createdAt");

-- CreateIndex
CREATE INDEX "StudentDataset_domain_idx" ON "StudentDataset"("domain");

-- CreateIndex
CREATE INDEX "StudentDataset_studentLevel_idx" ON "StudentDataset"("studentLevel");

-- CreateIndex
CREATE INDEX "StudentDataset_tags_idx" ON "StudentDataset"("tags");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKeyConfig_userId_key" ON "ApiKeyConfig"("userId");
