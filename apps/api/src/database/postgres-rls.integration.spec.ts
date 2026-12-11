import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDatabase = databaseUrl ? describe : describe.skip;

describeIfDatabase("PostgreSQL row-level security integration", () => {
  const admin = new PrismaClient();
  const roleName = "exam_rls_test_app";
  const rolePassword = "rls-test-only-password";
  let app: PrismaClient;

  beforeAll(async () => {
    await admin.$connect();
    await admin.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${roleName}') THEN
          CREATE ROLE ${roleName} LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOBYPASSRLS;
        END IF;
      END
      $$
    `);
    await admin.$executeRawUnsafe(`ALTER ROLE ${roleName} WITH LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOBYPASSRLS`);
    await admin.$executeRawUnsafe(`
      GRANT CONNECT ON DATABASE ${(new URL(databaseUrl!)).pathname.slice(1)} TO ${roleName}
    `);
    const appUrl = new URL(databaseUrl!);
    appUrl.username = roleName;
    appUrl.password = rolePassword;
    appUrl.searchParams.set("connection_limit", "1");
    app = new PrismaClient({ datasources: { db: { url: appUrl.toString() } } });
    await app.$connect();
    const roles = await app.$queryRaw<Array<{ rolsuper: boolean; rolbypassrls: boolean }>>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user
    `;
    expect(roles).toEqual([{ rolsuper: false, rolbypassrls: false }]);
  });

  afterAll(async () => {
    if (app) await app.$disconnect();
    await admin.$executeRawUnsafe(`REVOKE CONNECT ON DATABASE ${(new URL(databaseUrl!)).pathname.slice(1)} FROM ${roleName}`);
    await admin.$executeRawUnsafe(`DROP ROLE IF EXISTS ${roleName}`);
    await admin.$disconnect();
  });

  it("isolates tenant reads and writes and denies access without tenant context", async () => {
    await app.$transaction(async tx => {
      await tx.$executeRawUnsafe(`
        CREATE TEMP TABLE "tenant_rls_probe" (
          id text PRIMARY KEY,
          organization_id text NOT NULL,
          payload text NOT NULL
        ) ON COMMIT DROP
      `);
      await tx.$executeRawUnsafe('ALTER TABLE "tenant_rls_probe" ENABLE ROW LEVEL SECURITY');
      await tx.$executeRawUnsafe('ALTER TABLE "tenant_rls_probe" FORCE ROW LEVEL SECURITY');
      await tx.$executeRawUnsafe(`
        CREATE POLICY "tenant_isolation" ON "tenant_rls_probe"
        USING (organization_id = current_setting('app.current_organization_id', true))
        WITH CHECK (organization_id = current_setting('app.current_organization_id', true))
      `);

      await tx.$executeRaw`SELECT set_config('app.current_organization_id', 'org-a', true)`;
      await tx.$executeRaw`INSERT INTO "tenant_rls_probe" (id, organization_id, payload) VALUES ('a-1', 'org-a', 'A secret')`;
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', 'org-b', true)`;
      await tx.$executeRaw`INSERT INTO "tenant_rls_probe" (id, organization_id, payload) VALUES ('b-1', 'org-b', 'B secret')`;
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', 'org-a', true)`;

      const visibleToA = await tx.$queryRaw<Array<{ id: string; payload: string }>>`
        SELECT id, payload FROM "tenant_rls_probe" ORDER BY id
      `;
      expect(visibleToA).toEqual([{ id: "a-1", payload: "A secret" }]);

      const updateOtherTenant = await tx.$executeRaw`
        UPDATE "tenant_rls_probe" SET payload = 'tampered' WHERE id = 'b-1'
      `;
      const deleteOtherTenant = await tx.$executeRaw`
        DELETE FROM "tenant_rls_probe" WHERE id = 'b-1'
      `;
      expect(updateOtherTenant).toBe(0);
      expect(deleteOtherTenant).toBe(0);

      await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
      const visibleWithoutTenant = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "tenant_rls_probe"
      `;
      expect(visibleWithoutTenant).toEqual([]);
      await expect(tx.$executeRaw`
        INSERT INTO "tenant_rls_probe" (id, organization_id, payload) VALUES ('no-tenant', 'org-a', 'blocked')
      `).rejects.toThrow();
    });
  });
 
  it("clears transaction-local tenant context before a pooled connection is reused", async () => {
    await app.$transaction(async tx => {
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', 'org-temporary', true)`;
      const inside = await tx.$queryRaw<Array<{ tenant: string | null }>>`
        SELECT current_setting('app.current_organization_id', true) AS tenant
      `;
      expect(inside[0].tenant).toBe("org-temporary");
    });

    const outside = await app.$queryRaw<Array<{ tenant: string | null }>>`
      SELECT current_setting('app.current_organization_id', true) AS tenant
    `;
    expect(outside[0].tenant).toBe("");
  });

  it("enforces tenant isolation on the real Question table", async () => {
    const suffix = Date.now().toString();
    const userId = `rls-user-${suffix}`;
    const orgA = `rls-org-a-${suffix}`;
    const orgB = `rls-org-b-${suffix}`;
    const questionA = `rls-question-a-${suffix}`;
    const questionB = `rls-question-b-${suffix}`;
    const policyName = "question_org_isolation_integration";

    await admin.user.create({
      data: { id: userId, email: `rls-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "RLS" },
    });
    await admin.organization.create({ data: { id: orgA, name: "RLS Org A", slug: `rls-a-${suffix}` } });
    await admin.organization.create({ data: { id: orgB, name: "RLS Org B", slug: `rls-b-${suffix}` } });
    await admin.question.create({
      data: { id: questionA, ownerType: "ORGANIZATION", organizationId: orgA, createdById: userId, type: "MCQ_SINGLE" },
    });
    await admin.question.create({
      data: { id: questionB, ownerType: "ORGANIZATION", organizationId: orgB, createdById: userId, type: "MCQ_SINGLE" },
    });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "Question" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Question" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "Question"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Question" TO ${roleName}`);

      const insertedForA = `rls-question-insert-a-${suffix}`;
      const rejectedForB = `rls-question-insert-b-${suffix}`;

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "Question" ("id", "ownerType", "organizationId", "createdById", "type", "updatedAt")
          VALUES (${insertedForA}, 'ORGANIZATION'::"QuestionOwnerType", ${orgA}, ${userId}, 'MCQ_SINGLE'::"QuestionType", CURRENT_TIMESTAMP)
        `;
      });

      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "Question" ("id", "ownerType", "organizationId", "createdById", "type", "updatedAt")
          VALUES (${rejectedForB}, 'ORGANIZATION'::"QuestionOwnerType", ${orgB}, ${userId}, 'MCQ_SINGLE'::"QuestionType", CURRENT_TIMESTAMP)
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const visible = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Question" WHERE id IN (${questionA}, ${questionB}, ${insertedForA}) ORDER BY id
        `;
        expect(visible).toEqual([{ id: questionA }, { id: insertedForA }]);

        const updateOtherTenant = await tx.$executeRaw`
          UPDATE "Question" SET status = 'ARCHIVED'::"QuestionStatus" WHERE id = ${questionB}
        `;
        const deleteOtherTenant = await tx.$executeRaw`
          DELETE FROM "Question" WHERE id = ${questionB}
        `;
        expect(updateOtherTenant).toBe(0);
        expect(deleteOtherTenant).toBe(0);

        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        const withoutContext = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Question" WHERE id IN (${questionA}, ${questionB})
        `;
        expect(withoutContext).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "Question"`);
      await admin.$executeRawUnsafe('ALTER TABLE "Question" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Question" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "Question" FROM ${roleName}`);
      await admin.question.deleteMany({ where: { id: { in: [questionA, questionB, `rls-question-insert-a-${suffix}`] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
      await admin.user.delete({ where: { id: userId } });
    }
  });

  it("enforces tenant isolation on the real Test table", async () => {
    const suffix = Date.now().toString();
    const orgA = `rls-test-org-a-${suffix}`;
    const orgB = `rls-test-org-b-${suffix}`;
    const testA = `rls-test-a-${suffix}`;
    const testB = `rls-test-b-${suffix}`;
    const insertedForA = `rls-test-insert-a-${suffix}`;
    const policyName = "test_org_isolation_integration";

    await admin.organization.create({ data: { id: orgA, name: "RLS Test Org A", slug: `rls-test-a-${suffix}` } });
    await admin.organization.create({ data: { id: orgB, name: "RLS Test Org B", slug: `rls-test-b-${suffix}` } });
    await admin.test.create({
      data: { id: testA, organizationId: orgA, createdById: "rls-test-creator", title: "Tenant A test" },
    });
    await admin.test.create({
      data: { id: testB, organizationId: orgB, createdById: "rls-test-creator", title: "Tenant B test" },
    });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "Test" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Test" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "Test"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Test" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "Test" ("id", "organizationId", "createdById", "title", "updatedAt")
          VALUES (${insertedForA}, ${orgA}, 'rls-test-creator', 'Tenant A inserted test', CURRENT_TIMESTAMP)
        `;
        const visible = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Test" WHERE id IN (${testA}, ${testB}, ${insertedForA}) ORDER BY id
        `;
        expect(visible).toEqual([{ id: testA }, { id: insertedForA }]);
        const updateOtherTenant = await tx.$executeRaw`
          UPDATE "Test" SET title = 'tampered' WHERE id = ${testB}
        `;
        const deleteOtherTenant = await tx.$executeRaw`
          DELETE FROM "Test" WHERE id = ${testB}
        `;
        expect(updateOtherTenant).toBe(0);
        expect(deleteOtherTenant).toBe(0);
      });

      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "Test" ("id", "organizationId", "createdById", "title", "updatedAt")
          VALUES (${`rls-test-rejected-b-${suffix}`}, ${orgB}, 'rls-test-creator', 'Rejected', CURRENT_TIMESTAMP)
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        const withoutContext = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Test" WHERE id IN (${testA}, ${testB})
        `;
        expect(withoutContext).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "Test"`);
      await admin.$executeRawUnsafe('ALTER TABLE "Test" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Test" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "Test" FROM ${roleName}`);
      await admin.test.deleteMany({ where: { id: { in: [testA, testB, insertedForA] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
    }
  });


  it("enforces tenant isolation on the real TestAssignment table", async () => {
    const suffix = Date.now().toString();
    const orgA = `rls-assignment-org-a-${suffix}`;
    const orgB = `rls-assignment-org-b-${suffix}`;
    const testA = `rls-assignment-test-a-${suffix}`;
    const testB = `rls-assignment-test-b-${suffix}`;
    const versionA = `rls-assignment-version-a-${suffix}`;
    const versionB = `rls-assignment-version-b-${suffix}`;
    const assignmentA = `rls-assignment-a-${suffix}`;
    const assignmentB = `rls-assignment-b-${suffix}`;
    const insertedForA = `rls-assignment-insert-a-${suffix}`;
    const rejectedForB = `rls-assignment-rejected-b-${suffix}`;
    const policyName = "test_assignment_org_isolation_integration";

    await admin.organization.create({ data: { id: orgA, name: "RLS Assignment Org A", slug: `rls-assignment-a-${suffix}` } });
    await admin.organization.create({ data: { id: orgB, name: "RLS Assignment Org B", slug: `rls-assignment-b-${suffix}` } });
    await admin.test.create({ data: { id: testA, organizationId: orgA, createdById: "rls-assignment-creator", title: "Tenant A assignment test" } });
    await admin.test.create({ data: { id: testB, organizationId: orgB, createdById: "rls-assignment-creator", title: "Tenant B assignment test" } });
    await admin.testVersion.create({ data: { id: versionA, testId: testA, version: 1, durationSecs: 1800, totalMarks: 10 } });
    await admin.testVersion.create({ data: { id: versionB, testId: testB, version: 1, durationSecs: 1800, totalMarks: 10 } });
    await admin.testAssignment.create({
      data: { id: assignmentA, testVersionId: versionA, organizationId: orgA, assignedById: "rls-assignment-creator" },
    });
    await admin.testAssignment.create({
      data: { id: assignmentB, testVersionId: versionB, organizationId: orgB, assignedById: "rls-assignment-creator" },
    });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "TestAssignment"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "TestAssignment" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestAssignment" ("id", "testVersionId", "organizationId", "assignedById", "createdAt")
          VALUES (${insertedForA}, ${versionA}, ${orgA}, 'rls-assignment-creator', CURRENT_TIMESTAMP)
        `;
        const visible = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "TestAssignment"
          WHERE id IN (${assignmentA}, ${assignmentB}, ${insertedForA}) ORDER BY id
        `;
        expect(visible).toEqual([{ id: assignmentA }, { id: insertedForA }]);
        const updateOtherTenant = await tx.$executeRaw`
          UPDATE "TestAssignment" SET "maxAttempts" = 9 WHERE id = ${assignmentB}
        `;
        const deleteOtherTenant = await tx.$executeRaw`
          DELETE FROM "TestAssignment" WHERE id = ${assignmentB}
        `;
        expect(updateOtherTenant).toBe(0);
        expect(deleteOtherTenant).toBe(0);
      });

      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestAssignment" ("id", "testVersionId", "organizationId", "assignedById", "createdAt")
          VALUES (${rejectedForB}, ${versionB}, ${orgB}, 'rls-assignment-creator', CURRENT_TIMESTAMP)
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        const withoutContext = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "TestAssignment" WHERE id IN (${assignmentA}, ${assignmentB})
        `;
        expect(withoutContext).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "TestAssignment"`);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "TestAssignment" FROM ${roleName}`);
      await admin.testAssignment.deleteMany({ where: { id: { in: [assignmentA, assignmentB, insertedForA] } } });
      await admin.testVersion.deleteMany({ where: { id: { in: [versionA, versionB] } } });
      await admin.test.deleteMany({ where: { id: { in: [testA, testB] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
    }
  });


  it("enforces user ownership on standalone TestAttempt rows", async () => {
    const suffix = Date.now().toString();
    const userA = `rls-attempt-user-a-${suffix}`;
    const userB = `rls-attempt-user-b-${suffix}`;
    const org = `rls-attempt-org-${suffix}`;
    const testId = `rls-attempt-test-${suffix}`;
    const versionId = `rls-attempt-version-${suffix}`;
    const attemptA = `rls-attempt-a-${suffix}`;
    const attemptB = `rls-attempt-b-${suffix}`;
    const insertedForA = `rls-attempt-insert-a-${suffix}`;
    const policyName = "test_attempt_user_isolation_integration";

    await admin.user.createMany({ data: [
      { id: userA, email: `rls-attempt-a-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Attempt A" },
      { id: userB, email: `rls-attempt-b-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Attempt B" },
    ] });
    await admin.organization.create({ data: { id: org, name: "RLS Attempt Org", slug: `rls-attempt-org-${suffix}` } });
    await admin.test.create({ data: { id: testId, organizationId: org, createdById: userA, title: "Attempt policy test" } });
    await admin.testVersion.create({ data: { id: versionId, testId, version: 1, durationSecs: 1800, totalMarks: 10 } });
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await admin.testAttempt.createMany({ data: [
      { id: attemptA, testVersionId: versionId, userId: userA, expiresAt },
      { id: attemptB, testVersionId: versionId, userId: userB, expiresAt },
    ] });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "TestAttempt"
        USING ("userId" = current_setting('app.current_user_id', true))
        WITH CHECK ("userId" = current_setting('app.current_user_id', true))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "TestAttempt" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestAttempt" ("id", "testVersionId", "userId", "expiresAt")
          VALUES (${insertedForA}, ${versionId}, ${userA}, ${expiresAt})
        `;
        const visible = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "TestAttempt"
          WHERE id IN (${attemptA}, ${attemptB}, ${insertedForA}) ORDER BY id
        `;
        expect(visible).toEqual([{ id: attemptA }, { id: insertedForA }]);
        const updateOtherUser = await tx.$executeRaw`
          UPDATE "TestAttempt" SET status = 'SUBMITTED'::"AttemptStatus" WHERE id = ${attemptB}
        `;
        const deleteOtherUser = await tx.$executeRaw`
          DELETE FROM "TestAttempt" WHERE id = ${attemptB}
        `;
        expect(updateOtherUser).toBe(0);
        expect(deleteOtherUser).toBe(0);
      });

      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestAttempt" ("id", "testVersionId", "userId", "expiresAt")
          VALUES (${`rls-attempt-rejected-b-${suffix}`}, ${versionId}, ${userB}, ${expiresAt})
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', '', true)`;
        const withoutContext = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "TestAttempt" WHERE id IN (${attemptA}, ${attemptB})
        `;
        expect(withoutContext).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "TestAttempt"`);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "TestAttempt" FROM ${roleName}`);
      await admin.testAttempt.deleteMany({ where: { id: { in: [attemptA, attemptB, insertedForA] } } });
      await admin.testVersion.deleteMany({ where: { id: versionId } });
      await admin.test.deleteMany({ where: { id: testId } });
      await admin.organization.deleteMany({ where: { id: org } });
      await admin.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    }
  });


  it("restricts AttemptAnswer access through the owning TestAttempt", async () => {
    const suffix = Date.now().toString();
    const userA = `rls-answer-user-a-${suffix}`;
    const userB = `rls-answer-user-b-${suffix}`;
    const org = `rls-answer-org-${suffix}`;
    const testId = `rls-answer-test-${suffix}`;
    const versionId = `rls-answer-version-${suffix}`;
    const attemptA = `rls-answer-attempt-a-${suffix}`;
    const attemptB = `rls-answer-attempt-b-${suffix}`;
    const answerA = `rls-answer-a-${suffix}`;
    const answerB = `rls-answer-b-${suffix}`;
    const insertedForA = `rls-answer-insert-a-${suffix}`;
    const policyName = "attempt_answer_parent_user_isolation_integration";
    const parentPolicyName = "test_attempt_parent_user_isolation_integration";

    await admin.user.createMany({ data: [
      { id: userA, email: `rls-answer-a-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Answer A" },
      { id: userB, email: `rls-answer-b-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Answer B" },
    ] });
    await admin.organization.create({ data: { id: org, name: "RLS Answer Org", slug: `rls-answer-org-${suffix}` } });
    await admin.test.create({ data: { id: testId, organizationId: org, createdById: userA, title: "Answer policy test" } });
    await admin.testVersion.create({ data: { id: versionId, testId, version: 1, durationSecs: 1800, totalMarks: 10 } });
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await admin.testAttempt.createMany({ data: [
      { id: attemptA, testVersionId: versionId, userId: userA, expiresAt },
      { id: attemptB, testVersionId: versionId, userId: userB, expiresAt },
    ] });
    await admin.testSection.create({ data: { id: `rls-answer-section-${suffix}`, testVersionId: versionId, title: "Section", position: 1 } });
    const sectionId = `rls-answer-section-${suffix}`;
    const testQuestionId = `rls-answer-question-${suffix}`;
    const insertedQuestionId = `rls-answer-insert-question-${suffix}`;
    await admin.testQuestion.createMany({ data: [
      { id: testQuestionId, sectionId, questionId: `question-${suffix}`, questionVersionId: `question-version-${suffix}`, position: 1, marks: 1 },
      { id: insertedQuestionId, sectionId, questionId: `question-insert-${suffix}`, questionVersionId: `question-version-insert-${suffix}`, position: 2, marks: 1 },
    ] });
    await admin.attemptAnswer.createMany({ data: [
      { id: answerA, attemptId: attemptA, testQuestionId, response: { choice: "A" } },
      { id: answerB, attemptId: attemptB, testQuestionId, response: { choice: "B" } },
    ] });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`CREATE POLICY "${parentPolicyName}" ON "TestAttempt" USING ("userId" = current_setting('app.current_user_id', true)) WITH CHECK ("userId" = current_setting('app.current_user_id', true))`);
      await admin.$executeRawUnsafe('ALTER TABLE "AttemptAnswer" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "AttemptAnswer" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "AttemptAnswer"
        USING (EXISTS (
          SELECT 1 FROM "TestAttempt" a
          WHERE a.id = "AttemptAnswer"."attemptId"
            AND a."userId" = current_setting('app.current_user_id', true)
        ))
        WITH CHECK (EXISTS (
          SELECT 1 FROM "TestAttempt" a
          WHERE a.id = "AttemptAnswer"."attemptId"
            AND a."userId" = current_setting('app.current_user_id', true)
        ))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "AttemptAnswer" TO ${roleName}`);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "TestAttempt" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userA}, true)`;
        const visible = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "AttemptAnswer" WHERE id IN (${answerA}, ${answerB}) ORDER BY id
        `;
        expect(visible).toEqual([{ id: answerA }]);

        const updateOtherUser = await tx.$executeRaw`
          UPDATE "AttemptAnswer" SET response = '{"choice":"tampered"}'::jsonb WHERE id = ${answerB}
        `;
        const deleteOtherUser = await tx.$executeRaw`
          DELETE FROM "AttemptAnswer" WHERE id = ${answerB}
        `;
        expect(updateOtherUser).toBe(0);
        expect(deleteOtherUser).toBe(0);

        await tx.$executeRaw`
          INSERT INTO "AttemptAnswer" ("id", "attemptId", "testQuestionId", "response", "savedAt")
          VALUES (${insertedForA}, ${attemptA}, ${insertedQuestionId}, '{"choice":"C"}'::jsonb, CURRENT_TIMESTAMP)
        `;
        const visibleAfterInsert = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "AttemptAnswer" WHERE id IN (${answerA}, ${answerB}, ${insertedForA}) ORDER BY id
        `;
        expect(visibleAfterInsert).toEqual([{ id: answerA }, { id: insertedForA }]);
      });

      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "AttemptAnswer" ("id", "attemptId", "testQuestionId", "response", "savedAt")
          VALUES (${`rls-answer-rejected-b-${suffix}`}, ${attemptB}, ${testQuestionId}, '{"choice":"X"}'::jsonb, CURRENT_TIMESTAMP)
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', '', true)`;
        const withoutContext = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "AttemptAnswer" WHERE id IN (${answerA}, ${answerB})
        `;
        expect(withoutContext).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${parentPolicyName}" ON "TestAttempt"`);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "AttemptAnswer"`);
      await admin.$executeRawUnsafe('ALTER TABLE "AttemptAnswer" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "AttemptAnswer" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "AttemptAnswer" FROM ${roleName}`);
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "TestAttempt" FROM ${roleName}`);
      await admin.attemptAnswer.deleteMany({ where: { id: { in: [answerA, answerB, insertedForA] } } });
      await admin.testQuestion.deleteMany({ where: { id: { in: [testQuestionId, insertedQuestionId] } } });
      await admin.testSection.deleteMany({ where: { id: sectionId } });
      await admin.testAttempt.deleteMany({ where: { id: { in: [attemptA, attemptB] } } });
      await admin.testVersion.deleteMany({ where: { id: versionId } });
      await admin.test.deleteMany({ where: { id: testId } });
      await admin.organization.deleteMany({ where: { id: org } });
      await admin.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    }
  });


  it("requires the matching organization context for assigned attempts", async () => {
    const suffix = Date.now().toString();
    const userId = `rls-assigned-user-${suffix}`;
    const orgId = `rls-assigned-org-${suffix}`;
    const testId = `rls-assigned-test-${suffix}`;
    const versionId = `rls-assigned-version-${suffix}`;
    const assignmentId = `rls-assigned-assignment-${suffix}`;
    const attemptId = `rls-assigned-attempt-${suffix}`;
    const assignmentPolicy = "assigned_attempt_assignment_org_integration";
    const attemptPolicy = "assigned_attempt_user_org_integration";

    await admin.user.create({ data: { id: userId, email: `rls-assigned-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Assigned" } });
    await admin.organization.create({ data: { id: orgId, name: "Assigned Attempt Org", slug: `rls-assigned-${suffix}` } });
    await admin.test.create({ data: { id: testId, organizationId: orgId, createdById: userId, title: "Assigned attempt test" } });
    await admin.testVersion.create({ data: { id: versionId, testId, version: 1, durationSecs: 1800, totalMarks: 10 } });
    await admin.testAssignment.create({ data: { id: assignmentId, testVersionId: versionId, organizationId: orgId, assignedById: userId } });
    await admin.testAttempt.create({ data: { id: attemptId, testVersionId: versionId, assignmentId, userId, expiresAt: new Date(Date.now() + 3600000) } });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`CREATE POLICY "${assignmentPolicy}" ON "TestAssignment" USING ("organizationId" = current_setting('app.current_organization_id', true)) WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))`);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`CREATE POLICY "${attemptPolicy}" ON "TestAttempt" USING ("userId" = current_setting('app.current_user_id', true) AND ("assignmentId" IS NULL OR EXISTS (SELECT 1 FROM "TestAssignment" ta WHERE ta.id = "TestAttempt"."assignmentId" AND ta."organizationId" = NULLIF(current_setting('app.current_organization_id', true), '')))) WITH CHECK ("userId" = current_setting('app.current_user_id', true) AND ("assignmentId" IS NULL OR EXISTS (SELECT 1 FROM "TestAssignment" ta WHERE ta.id = "TestAttempt"."assignmentId" AND ta."organizationId" = NULLIF(current_setting('app.current_organization_id', true), ''))))`);
      await admin.$executeRawUnsafe(`GRANT SELECT ON TABLE "TestAssignment", "TestAttempt" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRawUnsafe("SELECT set_config('app.current_user_id', $1, true)", userId);
        await tx.$executeRawUnsafe("SELECT set_config('app.current_organization_id', $1, true)", orgId);
        const visible = await tx.$queryRawUnsafe<Array<{ id: string }>>('SELECT id FROM "TestAttempt" WHERE id = $1', attemptId);
        expect(visible).toEqual([{ id: attemptId }]);
      });

      await app.$transaction(async tx => {
        await tx.$executeRawUnsafe("SELECT set_config('app.current_user_id', $1, true)", userId);
        await tx.$executeRawUnsafe("SELECT set_config('app.current_organization_id', $1, true)", "another-org");
        const wrongTenant = await tx.$queryRawUnsafe<Array<{ id: string }>>('SELECT id FROM "TestAttempt" WHERE id = $1', attemptId);
        expect(wrongTenant).toEqual([]);
      });

      await app.$transaction(async tx => {
        await tx.$executeRawUnsafe("SELECT set_config('app.current_user_id', $1, true)", userId);
        await tx.$executeRawUnsafe("SELECT set_config('app.current_organization_id', $1, true)", "");
        const noTenant = await tx.$queryRawUnsafe<Array<{ id: string }>>('SELECT id FROM "TestAttempt" WHERE id = $1', attemptId);
        expect(noTenant).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${attemptPolicy}" ON "TestAttempt"`);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAttempt" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${assignmentPolicy}" ON "TestAssignment"`);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT ON TABLE "TestAssignment", "TestAttempt" FROM ${roleName}`);
      await admin.testAttempt.deleteMany({ where: { id: attemptId } });
      await admin.testAssignment.deleteMany({ where: { id: assignmentId } });
      await admin.testVersion.deleteMany({ where: { id: versionId } });
      await admin.test.deleteMany({ where: { id: testId } });
      await admin.organization.deleteMany({ where: { id: orgId } });
      await admin.user.delete({ where: { id: userId } });
    }
  });


  it("enforces organization isolation on the real Invitation table", async () => {
    const suffix = Date.now().toString();
    const userId = `rls-inviter-${suffix}`;
    const orgA = `rls-invitation-org-a-${suffix}`;
    const orgB = `rls-invitation-org-b-${suffix}`;
    const invitationA = `rls-invitation-a-${suffix}`;
    const invitationB = `rls-invitation-b-${suffix}`;
    const policyName = "invitation_org_isolation_integration";

    await admin.user.create({
      data: { id: userId, email: `rls-inviter-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Invitation" },
    });
    await admin.organization.createMany({ data: [
      { id: orgA, name: "Invitation Org A", slug: `rls-invitation-a-${suffix}` },
      { id: orgB, name: "Invitation Org B", slug: `rls-invitation-b-${suffix}` },
    ] });
    await admin.invitation.createMany({ data: [
      { id: invitationA, organizationId: orgA, email: `a-${suffix}@example.test`, role: "FACULTY", tokenHash: `hash-a-${suffix}`, invitedById: userId, expiresAt: new Date(Date.now() + 3600000) },
      { id: invitationB, organizationId: orgB, email: `b-${suffix}@example.test`, role: "FACULTY", tokenHash: `hash-b-${suffix}`, invitedById: userId, expiresAt: new Date(Date.now() + 3600000) },
    ] });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Invitation" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "Invitation"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Invitation" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const visible = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Invitation" WHERE id IN (${invitationA}, ${invitationB}) ORDER BY id
        `;
        expect(visible).toEqual([{ id: invitationA }]);
        const hiddenUpdate = await tx.$executeRaw`UPDATE "Invitation" SET status = 'REVOKED'::"InvitationStatus" WHERE id = ${invitationB}`;
        const hiddenDelete = await tx.$executeRaw`DELETE FROM "Invitation" WHERE id = ${invitationB}`;
        expect(hiddenUpdate).toBe(0);
        expect(hiddenDelete).toBe(0);
      });
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "Invitation" ("id", "organizationId", "email", "role", "tokenHash", "invitedById", "expiresAt")
          VALUES (${`rls-invitation-cross-${suffix}`}, ${orgB}, 'cross@example.test', 'FACULTY'::"MembershipRole", ${`hash-cross-${suffix}`}, ${userId}, CURRENT_TIMESTAMP + INTERVAL '1 hour')
        `;
      })).rejects.toThrow();
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Invitation"`;
        expect(rows).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "Invitation"`);
      await admin.$executeRawUnsafe('ALTER TABLE "Invitation" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Invitation" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "Invitation" FROM ${roleName}`);
      await admin.invitation.deleteMany({ where: { id: { in: [invitationA, invitationB] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
      await admin.user.delete({ where: { id: userId } });
    }
  });


  it("enforces organization isolation on the real Membership table", async () => {
    const suffix = Date.now().toString();
    const userA = `rls-member-a-${suffix}`;
    const userB = `rls-member-b-${suffix}`;
    const orgA = `rls-membership-org-a-${suffix}`;
    const orgB = `rls-membership-org-b-${suffix}`;
    const membershipA = `rls-membership-a-${suffix}`;
    const membershipB = `rls-membership-b-${suffix}`;
    const insertedForA = `rls-membership-insert-a-${suffix}`;
    const policyName = "membership_org_isolation_integration";

    await admin.user.createMany({ data: [
      { id: userA, email: `rls-member-a-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Member A" },
      { id: userB, email: `rls-member-b-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Member B" },
    ] });
    await admin.organization.createMany({ data: [
      { id: orgA, name: "Membership Org A", slug: `rls-membership-a-${suffix}` },
      { id: orgB, name: "Membership Org B", slug: `rls-membership-b-${suffix}` },
    ] });
    await admin.membership.createMany({ data: [
      { id: membershipA, userId: userA, organizationId: orgA, role: "FACULTY" },
      { id: membershipB, userId: userB, organizationId: orgB, role: "STUDENT" },
    ] });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Membership" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "Membership"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Membership" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const visible = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Membership" WHERE id IN (${membershipA}, ${membershipB}) ORDER BY id
        `;
        expect(visible).toEqual([{ id: membershipA }]);

        await tx.$executeRaw`
          INSERT INTO "Membership" ("id", "userId", "organizationId", "role", "createdAt")
          VALUES (${insertedForA}, ${userB}, ${orgA}, 'STUDENT'::"MembershipRole", CURRENT_TIMESTAMP)
        `;
        const hiddenUpdate = await tx.$executeRaw`
          UPDATE "Membership" SET role = 'PLATFORM_ADMIN'::"MembershipRole" WHERE id = ${membershipB}
        `;
        const hiddenDelete = await tx.$executeRaw`DELETE FROM "Membership" WHERE id = ${membershipB}`;
        expect(hiddenUpdate).toBe(0);
        expect(hiddenDelete).toBe(0);
      });

      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "Membership" ("id", "userId", "organizationId", "role", "createdAt")
          VALUES (${`rls-membership-cross-${suffix}`}, ${userB}, ${orgB}, 'STUDENT'::"MembershipRole", CURRENT_TIMESTAMP)
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        const withoutContext = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Membership" WHERE id IN (${membershipA}, ${membershipB}, ${insertedForA})
        `;
        expect(withoutContext).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "Membership"`);
      await admin.$executeRawUnsafe('ALTER TABLE "Membership" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Membership" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "Membership" FROM ${roleName}`);
      await admin.membership.deleteMany({ where: { id: { in: [membershipA, membershipB, insertedForA] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
      await admin.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    }
  });


  it("enforces organization isolation on the real AuditLog table", async () => {
    const suffix = Date.now().toString();
    const userId = `rls-audit-user-${suffix}`;
    const orgA = `rls-audit-org-a-${suffix}`;
    const orgB = `rls-audit-org-b-${suffix}`;
    const logA = `rls-audit-a-${suffix}`;
    const logB = `rls-audit-b-${suffix}`;
    const globalLog = `rls-audit-global-${suffix}`;
    const policyName = "audit_log_org_isolation_integration";

    await admin.user.create({ data: {
      id: userId, email: `rls-audit-${suffix}@example.test`,
      passwordHash: "not-a-login", firstName: "Audit Actor",
    } });
    await admin.organization.createMany({ data: [
      { id: orgA, name: "Audit Org A", slug: `rls-audit-a-${suffix}` },
      { id: orgB, name: "Audit Org B", slug: `rls-audit-b-${suffix}` },
    ] });
    await admin.auditLog.createMany({ data: [
      { id: logA, organizationId: orgA, actorId: userId, action: "TEST_A", resourceType: "Test" },
      { id: logB, organizationId: orgB, actorId: userId, action: "TEST_B", resourceType: "Test" },
      { id: globalLog, organizationId: null, actorId: userId, action: "GLOBAL_TEST", resourceType: "User" },
    ] });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "AuditLog" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "AuditLog"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "AuditLog" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const visible = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "AuditLog" WHERE id IN (${logA}, ${logB}, ${globalLog}) ORDER BY id
        `;
        expect(visible).toEqual([{ id: logA }]);
        const hiddenUpdate = await tx.$executeRaw`
          UPDATE "AuditLog" SET action = 'TAMPERED' WHERE id = ${logB}
        `;
        const hiddenDelete = await tx.$executeRaw`DELETE FROM "AuditLog" WHERE id = ${logB}`;
        expect(hiddenUpdate).toBe(0);
        expect(hiddenDelete).toBe(0);
      });

      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "AuditLog" ("id", "organizationId", "actorId", "action", "resourceType", "createdAt")
          VALUES (${`rls-audit-cross-${suffix}`}, ${orgB}, ${userId}, 'CROSS_TENANT', 'Test', CURRENT_TIMESTAMP)
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        const withoutContext = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "AuditLog" WHERE id IN (${logA}, ${logB}, ${globalLog})
        `;
        expect(withoutContext).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "AuditLog"`);
      await admin.$executeRawUnsafe('ALTER TABLE "AuditLog" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "AuditLog" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "AuditLog" FROM ${roleName}`);
      await admin.auditLog.deleteMany({ where: { id: { in: [logA, logB, globalLog] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
      await admin.user.delete({ where: { id: userId } });
    }
  });


  it("limits invitation bootstrap reads to the authenticated user and matching token hash", async () => {
    const suffix = Date.now().toString();
    const userId = `rls-inviter-${suffix}`;
    const otherUserId = `rls-other-inviter-${suffix}`;
    const organizationId = `rls-invitation-org-${suffix}`;
    const invitationId = `rls-invitation-${suffix}`;
    const tokenHash = `a${suffix.padEnd(63, "b").slice(0, 63)}`;
    const policyName = "invitation_token_bootstrap_integration";

    await admin.user.createMany({ data: [
      { id: userId, email: "student@example.test", passwordHash: "not-a-login", firstName: "RLS Invitation" },
      { id: otherUserId, email: "other@example.test", passwordHash: "not-a-login", firstName: "Other User" },
    ] });
    await admin.organization.create({
      data: { id: organizationId, name: "RLS Invitation Org", slug: `rls-invitation-${suffix}` },
    });
    await admin.invitation.create({
      data: {
        id: invitationId,
        organizationId,
        email: "student@example.test",
        role: "STUDENT",
        tokenHash,
        invitedById: userId,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Invitation" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "Invitation"
        FOR SELECT
        USING (
          EXISTS (
            SELECT 1 FROM "User" u
            WHERE u.id = NULLIF(current_setting('app.current_user_id', true), '')
              AND lower(u.email) = lower("Invitation"."email")
          )
          AND "tokenHash" = NULLIF(current_setting('app.current_invitation_token_hash', true), '')
          AND "status" = 'PENDING'::"InvitationStatus"
          AND "expiresAt" > CURRENT_TIMESTAMP
        )
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT ON TABLE "Invitation", "User" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
        await tx.$executeRaw`SELECT set_config('app.current_invitation_token_hash', ${tokenHash}, true)`;
        const matching = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Invitation" WHERE id = ${invitationId}
        `;
        expect(matching).toEqual([{ id: invitationId }]);

        await tx.$executeRaw`SELECT set_config('app.current_invitation_token_hash', 'wrong-token-hash', true)`;
        const wrongToken = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Invitation" WHERE id = ${invitationId}
        `;
        expect(wrongToken).toEqual([]);

        await tx.$executeRaw`SELECT set_config('app.current_invitation_token_hash', ${tokenHash}, true)`;
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${otherUserId}, true)`;
        const wrongUser = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Invitation" WHERE id = ${invitationId}
        `;
        expect(wrongUser).toEqual([]);

        await tx.$executeRaw`SELECT set_config('app.current_user_id', '', true)`;
        const missingUser = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Invitation" WHERE id = ${invitationId}
        `;
        expect(missingUser).toEqual([]);
      });

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
        const missingToken = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Invitation" WHERE id = ${invitationId}
        `;
        expect(missingToken).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "Invitation"`);
      await admin.$executeRawUnsafe('ALTER TABLE "Invitation" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Invitation" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT ON TABLE "Invitation", "User" FROM ${roleName}`);
      await admin.invitation.deleteMany({ where: { id: invitationId } });
      await admin.organization.delete({ where: { id: organizationId } });
      await admin.user.delete({ where: { id: userId } });
    }
  });


  it("limits refresh-session bootstrap reads to the exact presented token hash", async () => {
    const suffix = Date.now().toString();
    const userId = `rls-session-user-${suffix}`;
    const otherUserId = `rls-session-other-${suffix}`;
    const sessionId = `rls-session-${suffix}`;
    const otherSessionId = `rls-session-other-${suffix}`;
    const tokenHash = `a${suffix.padEnd(63, "c").slice(0, 63)}`;
    const otherTokenHash = `b${suffix.padEnd(63, "d").slice(0, 63)}`;
    const nextTokenHash = `c${suffix.padEnd(63, "e").slice(0, 63)}`;
    const createdSessionId = `rls-session-created-${suffix}`;
    const rejectedSessionId = `rls-session-rejected-${suffix}`;
    const noContextSessionId = `rls-session-no-context-${suffix}`;
    const createdTokenHash = `d${suffix.padEnd(63, "f").slice(0, 63)}`;
    const rejectedTokenHash = `e${suffix.padEnd(63, "a").slice(0, 63)}`;
    const noContextTokenHash = `f${suffix.padEnd(63, "b").slice(0, 63)}`;
    const policyName = "auth_session_token_bootstrap_integration";

    await admin.user.createMany({ data: [
      { id: userId, email: `session-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Session User" },
      { id: otherUserId, email: `session-other-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Other Session User" },
    ] });
    await admin.authSession.createMany({ data: [
      { id: sessionId, userId, refreshTokenHash: tokenHash, expiresAt: new Date(Date.now() + 60_000) },
      { id: otherSessionId, userId: otherUserId, refreshTokenHash: otherTokenHash, expiresAt: new Date(Date.now() + 60_000) },
    ] });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "AuthSession" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "AuthSession" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}" ON "AuthSession"
        FOR SELECT
        USING (
          (
            "refreshTokenHash" = NULLIF(current_setting('app.current_refresh_token_hash', true), '')
            OR "refreshTokenHash" = NULLIF(current_setting('app.current_next_refresh_token_hash', true), '')
          )
          AND "expiresAt" > CURRENT_TIMESTAMP
        )
      `);
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}_insert" ON "AuthSession"
        FOR INSERT
        WITH CHECK (
          "userId" = NULLIF(current_setting('app.current_user_id', true), '')
        )
      `);
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policyName}_update" ON "AuthSession"
        FOR UPDATE
        USING (
          "refreshTokenHash" = NULLIF(current_setting('app.current_refresh_token_hash', true), '')
          AND "revokedAt" IS NULL
          AND "expiresAt" > CURRENT_TIMESTAMP
        )
        WITH CHECK (
          "refreshTokenHash" = NULLIF(current_setting('app.current_refresh_token_hash', true), '')
          OR "refreshTokenHash" = NULLIF(current_setting('app.current_next_refresh_token_hash', true), '')
        )
      `);
      await admin.$executeRawUnsafe(`REVOKE UPDATE, DELETE ON TABLE "AuthSession" FROM ${roleName}`);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT ON TABLE "AuthSession" TO ${roleName}`);
      await admin.$executeRawUnsafe(`GRANT UPDATE ("refreshTokenHash", "expiresAt", "revokedAt") ON TABLE "AuthSession" TO ${roleName}`);

      // Session issuance must be restricted to the authenticated user context.
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
        await tx.$executeRaw`
          INSERT INTO "AuthSession" ("id", "userId", "refreshTokenHash", "expiresAt")
          VALUES (${createdSessionId}, ${userId}, ${createdTokenHash}, CURRENT_TIMESTAMP + INTERVAL '30 days')
        `;
      });
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
        await tx.$executeRaw`
          INSERT INTO "AuthSession" ("id", "userId", "refreshTokenHash", "expiresAt")
          VALUES (${rejectedSessionId}, ${otherUserId}, ${rejectedTokenHash}, CURRENT_TIMESTAMP + INTERVAL '30 days')
        `;
      })).rejects.toThrow();
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`
          INSERT INTO "AuthSession" ("id", "userId", "refreshTokenHash", "expiresAt")
          VALUES (${noContextSessionId}, ${userId}, ${noContextTokenHash}, CURRENT_TIMESTAMP + INTERVAL '30 days')
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', ${tokenHash}, true)`;
        const matching = await tx.$queryRaw<Array<{ id: string; userId: string }>>`
          SELECT id, "userId" FROM "AuthSession" ORDER BY id
        `;
        expect(matching).toEqual([{ id: sessionId, userId }]);

        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', ${otherTokenHash}, true)`;
        const otherToken = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "AuthSession"`;
        expect(otherToken).toEqual([{ id: otherSessionId }]);

        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', 'wrong-token-hash', true)`;
        const wrongToken = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "AuthSession"`;
        expect(wrongToken).toEqual([]);

        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', '', true)`;
        const missingToken = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "AuthSession"`;
        expect(missingToken).toEqual([]);
      });

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', ${tokenHash}, true)`;
        const hiddenUpdate = await tx.$executeRaw`UPDATE "AuthSession" SET "revokedAt" = CURRENT_TIMESTAMP WHERE id = ${otherSessionId}`;
        expect(hiddenUpdate).toBe(0);
      });

      // The runtime role may update only the refresh lifecycle columns.
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', ${tokenHash}, true)`;
        await tx.$executeRaw`UPDATE "AuthSession" SET "userId" = ${otherUserId} WHERE id = ${sessionId}`;
      })).rejects.toThrow();
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', ${tokenHash}, true)`;
        await tx.$executeRaw`UPDATE "AuthSession" SET "userAgent" = 'tampered' WHERE id = ${sessionId}`;
      })).rejects.toThrow();

      // Refresh rotation may replace the presented hash only with the
      // server-generated next hash carried in the same transaction context.
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', ${tokenHash}, true)`;
        await tx.$executeRaw`SELECT set_config('app.current_next_refresh_token_hash', ${nextTokenHash}, true)`;
        const rotated = await tx.$executeRaw`
          UPDATE "AuthSession"
          SET "refreshTokenHash" = ${nextTokenHash}, "expiresAt" = CURRENT_TIMESTAMP + INTERVAL '30 days'
          WHERE "refreshTokenHash" = ${tokenHash} AND "revokedAt" IS NULL
        `;
        expect(rotated).toBe(1);
      });

      // Logout's exact-token context may revoke its own matching session,
      // but must not reveal or mutate another user's session.
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', ${nextTokenHash}, true)`;
        const revoked = await tx.$executeRaw`
          UPDATE "AuthSession" SET "revokedAt" = CURRENT_TIMESTAMP
          WHERE "refreshTokenHash" = ${nextTokenHash} AND "revokedAt" IS NULL
        `;
        expect(revoked).toBe(1);
        const remainingVisible = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "AuthSession"`;
        // SELECT is token-scoped, so the presented session remains visible after revocation.
        expect(remainingVisible).toEqual([{ id: sessionId }]);
      });

      const persistedSessions = await admin.authSession.findMany({
        where: { id: { in: [sessionId, otherSessionId] } },
        orderBy: { id: "asc" },
        select: { id: true, revokedAt: true },
      });
      expect(persistedSessions).toEqual([
        { id: sessionId, revokedAt: expect.any(Date) },
        { id: otherSessionId, revokedAt: null },
      ]);
      expect(await admin.authSession.findUnique({ where: { id: sessionId }, select: { refreshTokenHash: true } }))
        .toEqual({ refreshTokenHash: nextTokenHash });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}_insert" ON "AuthSession"`);
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}_update" ON "AuthSession"`);
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policyName}" ON "AuthSession"`);
      await admin.$executeRawUnsafe('ALTER TABLE "AuthSession" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "AuthSession" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT ON TABLE "AuthSession" FROM ${roleName}`);
      await admin.$executeRawUnsafe(`REVOKE UPDATE ("refreshTokenHash", "expiresAt", "revokedAt") ON TABLE "AuthSession" FROM ${roleName}`);
      await admin.authSession.deleteMany({ where: { id: { in: [sessionId, otherSessionId, createdSessionId] } } });
      await admin.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
    }
  });

});