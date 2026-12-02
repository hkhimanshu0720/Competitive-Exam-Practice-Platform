CREATE TYPE "UserStatus" AS ENUM ('ACTIVE','INVITED','SUSPENDED');
CREATE TYPE "OrganizationStatus" AS ENUM ('ACTIVE','SUSPENDED');
CREATE TYPE "MembershipRole" AS ENUM ('STUDENT','FACULTY','INSTITUTE_ADMIN','PLATFORM_ADMIN');
CREATE TYPE "ExamCategory" AS ENUM ('JEE_MAIN','JEE_ADVANCED','NEET','SSC','BANKING','RAILWAY','GATE','CUET','CAT','OTHER');
CREATE TYPE "QuestionType" AS ENUM ('MCQ_SINGLE','MCQ_MULTIPLE','INTEGER','NUMERICAL');
CREATE TYPE "QuestionStatus" AS ENUM ('DRAFT','IN_REVIEW','APPROVED','ARCHIVED');
CREATE TYPE "QuestionOwnerType" AS ENUM ('PLATFORM','ORGANIZATION');
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING','ACCEPTED','EXPIRED','REVOKED');
CREATE TYPE "TestStatus" AS ENUM ('DRAFT','PUBLISHED','ARCHIVED');
CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS','SUBMITTED','EXPIRED','EVALUATED');

CREATE TABLE "User" (
 "id" TEXT NOT NULL, "email" TEXT NOT NULL, "passwordHash" TEXT NOT NULL,
 "firstName" TEXT NOT NULL, "lastName" TEXT, "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Organization" (
 "id" TEXT NOT NULL, "name" TEXT NOT NULL, "slug" TEXT NOT NULL,
 "status" "OrganizationStatus" NOT NULL DEFAULT 'ACTIVE',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AuthSession" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "refreshTokenHash" TEXT NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3), "userAgent" TEXT, "ipAddress" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Membership" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "organizationId" TEXT NOT NULL,
 "role" "MembershipRole" NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Invitation" (
 "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "email" TEXT NOT NULL, "role" "MembershipRole" NOT NULL,
 "tokenHash" TEXT NOT NULL, "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING', "invitedById" TEXT NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL, "acceptedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Exam" (
 "id" TEXT NOT NULL, "category" "ExamCategory" NOT NULL, "name" TEXT NOT NULL, "slug" TEXT NOT NULL,
 "description" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "Exam_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Subject" (
 "id" TEXT NOT NULL, "examId" TEXT NOT NULL, "name" TEXT NOT NULL, "slug" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Chapter" (
 "id" TEXT NOT NULL, "subjectId" TEXT NOT NULL, "name" TEXT NOT NULL, "slug" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Chapter_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Topic" (
 "id" TEXT NOT NULL, "chapterId" TEXT NOT NULL, "name" TEXT NOT NULL, "slug" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Topic_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Question" (
 "id" TEXT NOT NULL, "ownerType" "QuestionOwnerType" NOT NULL, "organizationId" TEXT, "createdById" TEXT NOT NULL,
 "type" "QuestionType" NOT NULL, "status" "QuestionStatus" NOT NULL DEFAULT 'DRAFT', "currentVersion" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "QuestionVersion" (
 "id" TEXT NOT NULL, "questionId" TEXT NOT NULL, "version" INTEGER NOT NULL, "stem" JSONB NOT NULL,
 "options" JSONB, "answerKey" JSONB, "explanation" JSONB, "marks" DECIMAL(8,2) NOT NULL DEFAULT 1,
 "negativeMarks" DECIMAL(8,2) NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "QuestionVersion_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AuditLog" (
 "id" TEXT NOT NULL, "organizationId" TEXT, "actorId" TEXT, "action" TEXT NOT NULL, "resourceType" TEXT NOT NULL,
 "resourceId" TEXT, "metadata" JSONB, "ipAddress" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Test" (
 "id" TEXT NOT NULL, "organizationId" TEXT, "createdById" TEXT NOT NULL, "title" TEXT NOT NULL, "description" TEXT,
 "status" "TestStatus" NOT NULL DEFAULT 'DRAFT', "currentVersion" INTEGER NOT NULL DEFAULT 0,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "Test_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TestVersion" (
 "id" TEXT NOT NULL, "testId" TEXT NOT NULL, "version" INTEGER NOT NULL, "instructions" JSONB,
 "durationSecs" INTEGER NOT NULL, "totalMarks" DECIMAL(10,2) NOT NULL, "publishedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "TestVersion_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TestSection" (
 "id" TEXT NOT NULL, "testVersionId" TEXT NOT NULL, "title" TEXT NOT NULL, "position" INTEGER NOT NULL,
 "durationSecs" INTEGER, CONSTRAINT "TestSection_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TestQuestion" (
 "id" TEXT NOT NULL, "sectionId" TEXT NOT NULL, "questionId" TEXT NOT NULL, "questionVersionId" TEXT NOT NULL,
 "position" INTEGER NOT NULL, "marks" DECIMAL(8,2) NOT NULL, "negativeMarks" DECIMAL(8,2) NOT NULL DEFAULT 0,
 CONSTRAINT "TestQuestion_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TestAssignment" (
 "id" TEXT NOT NULL, "testVersionId" TEXT NOT NULL, "organizationId" TEXT, "assignedById" TEXT NOT NULL,
 "startsAt" TIMESTAMP(3), "endsAt" TIMESTAMP(3), "maxAttempts" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "TestAssignment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TestAssignmentRecipient" (
 "id" TEXT NOT NULL, "assignmentId" TEXT NOT NULL, "userId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "TestAssignmentRecipient_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TestAttempt" (
 "id" TEXT NOT NULL, "testVersionId" TEXT NOT NULL, "assignmentId" TEXT, "userId" TEXT NOT NULL,
 "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS', "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3) NOT NULL, "submittedAt" TIMESTAMP(3), "evaluatedAt" TIMESTAMP(3), "score" DECIMAL(10,2),
 CONSTRAINT "TestAttempt_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AttemptAnswer" (
 "id" TEXT NOT NULL, "attemptId" TEXT NOT NULL, "testQuestionId" TEXT NOT NULL, "response" JSONB,
 "isCorrect" BOOLEAN, "awardedMarks" DECIMAL(8,2), "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AttemptAnswer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");
CREATE UNIQUE INDEX "AuthSession_refreshTokenHash_key" ON "AuthSession"("refreshTokenHash");
CREATE INDEX "AuthSession_userId_expiresAt_idx" ON "AuthSession"("userId","expiresAt");
CREATE UNIQUE INDEX "Membership_userId_organizationId_key" ON "Membership"("userId","organizationId");
CREATE INDEX "Membership_organizationId_role_idx" ON "Membership"("organizationId","role");
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");
CREATE INDEX "Invitation_organizationId_email_status_idx" ON "Invitation"("organizationId","email","status");
CREATE INDEX "Invitation_expiresAt_status_idx" ON "Invitation"("expiresAt","status");
CREATE INDEX "Exam_category_isActive_idx" ON "Exam"("category","isActive");
CREATE UNIQUE INDEX "Exam_slug_key" ON "Exam"("slug");
CREATE UNIQUE INDEX "Subject_examId_slug_key" ON "Subject"("examId","slug");
CREATE INDEX "Subject_examId_idx" ON "Subject"("examId");
CREATE UNIQUE INDEX "Chapter_subjectId_slug_key" ON "Chapter"("subjectId","slug");
CREATE INDEX "Chapter_subjectId_idx" ON "Chapter"("subjectId");
CREATE UNIQUE INDEX "Topic_chapterId_slug_key" ON "Topic"("chapterId","slug");
CREATE INDEX "Topic_chapterId_idx" ON "Topic"("chapterId");
CREATE INDEX "Question_ownerType_organizationId_status_idx" ON "Question"("ownerType","organizationId","status");
CREATE INDEX "Question_createdById_idx" ON "Question"("createdById");
CREATE UNIQUE INDEX "QuestionVersion_questionId_version_key" ON "QuestionVersion"("questionId","version");
CREATE INDEX "QuestionVersion_questionId_idx" ON "QuestionVersion"("questionId");
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId","createdAt");
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId","createdAt");
CREATE INDEX "AuditLog_resourceType_resourceId_idx" ON "AuditLog"("resourceType","resourceId");
CREATE INDEX "Test_organizationId_status_idx" ON "Test"("organizationId","status");
CREATE INDEX "Test_createdById_idx" ON "Test"("createdById");
CREATE UNIQUE INDEX "TestVersion_testId_version_key" ON "TestVersion"("testId","version");
CREATE INDEX "TestVersion_testId_publishedAt_idx" ON "TestVersion"("testId","publishedAt");
CREATE UNIQUE INDEX "TestSection_testVersionId_position_key" ON "TestSection"("testVersionId","position");
CREATE INDEX "TestSection_testVersionId_idx" ON "TestSection"("testVersionId");
CREATE UNIQUE INDEX "TestQuestion_sectionId_position_key" ON "TestQuestion"("sectionId","position");
CREATE INDEX "TestQuestion_questionId_questionVersionId_idx" ON "TestQuestion"("questionId","questionVersionId");
CREATE INDEX "TestAssignment_organizationId_startsAt_endsAt_idx" ON "TestAssignment"("organizationId","startsAt","endsAt");
CREATE INDEX "TestAssignment_testVersionId_idx" ON "TestAssignment"("testVersionId");
CREATE UNIQUE INDEX "TestAssignmentRecipient_assignmentId_userId_key" ON "TestAssignmentRecipient"("assignmentId","userId");
CREATE INDEX "TestAssignmentRecipient_userId_createdAt_idx" ON "TestAssignmentRecipient"("userId","createdAt");
CREATE INDEX "TestAttempt_userId_status_startedAt_idx" ON "TestAttempt"("userId","status","startedAt");
CREATE INDEX "TestAttempt_assignmentId_userId_idx" ON "TestAttempt"("assignmentId","userId");
CREATE UNIQUE INDEX "AttemptAnswer_attemptId_testQuestionId_key" ON "AttemptAnswer"("attemptId","testQuestionId");
CREATE INDEX "AttemptAnswer_attemptId_savedAt_idx" ON "AttemptAnswer"("attemptId","savedAt");

ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Topic" ADD CONSTRAINT "Topic_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Question" ADD CONSTRAINT "Question_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Question" ADD CONSTRAINT "Question_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TestVersion" ADD CONSTRAINT "TestVersion_testId_fkey" FOREIGN KEY ("testId") REFERENCES "Test"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TestSection" ADD CONSTRAINT "TestSection_testVersionId_fkey" FOREIGN KEY ("testVersionId") REFERENCES "TestVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TestQuestion" ADD CONSTRAINT "TestQuestion_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "TestSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TestAssignment" ADD CONSTRAINT "TestAssignment_testVersionId_fkey" FOREIGN KEY ("testVersionId") REFERENCES "TestVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TestAssignmentRecipient" ADD CONSTRAINT "TestAssignmentRecipient_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "TestAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TestAssignmentRecipient" ADD CONSTRAINT "TestAssignmentRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TestAttempt" ADD CONSTRAINT "TestAttempt_testVersionId_fkey" FOREIGN KEY ("testVersionId") REFERENCES "TestVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TestAttempt" ADD CONSTRAINT "TestAttempt_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "TestAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AttemptAnswer" ADD CONSTRAINT "AttemptAnswer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "TestAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
