-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailConflict" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ExtractionRun" ADD COLUMN     "requestKey" TEXT;

-- CreateTable
CREATE TABLE "KnowledgeSubmission" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "claimId" UUID,
    "text" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "actions" JSONB NOT NULL,
    "activeKey" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeReview" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "action" "ReviewAction" NOT NULL,
    "correctedText" TEXT,
    "reason" TEXT,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KnowledgeSubmission_projectId_authorId_createdAt_idx" ON "KnowledgeSubmission"("projectId", "authorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeSubmission_id_projectId_key" ON "KnowledgeSubmission"("id", "projectId");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeSubmission_projectId_activeKey_key" ON "KnowledgeSubmission"("projectId", "activeKey");

-- CreateIndex
CREATE INDEX "KnowledgeReview_projectId_action_createdAt_idx" ON "KnowledgeReview"("projectId", "action", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeReview_submissionId_sequence_key" ON "KnowledgeReview"("submissionId", "sequence");

-- CreateIndex
CREATE INDEX "ExtractionRun_requestedById_startedAt_idx" ON "ExtractionRun"("requestedById", "startedAt");

-- CreateIndex
CREATE INDEX "ExtractionRun_projectId_requestKey_startedAt_idx" ON "ExtractionRun"("projectId", "requestKey", "startedAt");

-- AddForeignKey
ALTER TABLE "KnowledgeSubmission" ADD CONSTRAINT "KnowledgeSubmission_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSubmission" ADD CONSTRAINT "KnowledgeSubmission_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSubmission" ADD CONSTRAINT "KnowledgeSubmission_claimId_projectId_fkey" FOREIGN KEY ("claimId", "projectId") REFERENCES "KnowledgeClaim"("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeReview" ADD CONSTRAINT "KnowledgeReview_submissionId_projectId_fkey" FOREIGN KEY ("submissionId", "projectId") REFERENCES "KnowledgeSubmission"("id", "projectId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeReview" ADD CONSTRAINT "KnowledgeReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeReview" ADD CONSTRAINT "KnowledgeReview_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "KnowledgeReview_one_final" ON "KnowledgeReview" ("submissionId") WHERE "action" <> 'DEFER';
ALTER TABLE "KnowledgeReview" ADD CONSTRAINT "KnowledgeReview_payload" CHECK (
  ("action" = 'EDIT') = ("correctedText" IS NOT NULL) AND
  ("action" NOT IN ('REJECT','DEFER') OR "reason" IS NOT NULL)
);
