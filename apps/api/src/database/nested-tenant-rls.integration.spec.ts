import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDatabase = databaseUrl ? describe : describe.skip;

describeIfDatabase("additional nested tenant-owned PostgreSQL RLS", () => {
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
    const database = new URL(databaseUrl!);
    const databaseName = database.pathname.slice(1);
    await admin.$executeRawUnsafe(`GRANT CONNECT ON DATABASE ${databaseName} TO ${roleName}`);
    database.username = roleName;
    database.password = rolePassword;
    database.searchParams.set("connection_limit", "1");
    app = new PrismaClient({ datasources: { db: { url: database.toString() } } });
    await app.$connect();
    const role = await app.$queryRaw<Array<{ rolsuper: boolean; rolbypassrls: boolean }>>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user
    `;
    expect(role).toEqual([{ rolsuper: false, rolbypassrls: false }]);
  });

  afterAll(async () => {
    if (app) await app.$disconnect();
    const databaseName = new URL(databaseUrl!).pathname.slice(1);
    await admin.$executeRawUnsafe(`REVOKE CONNECT ON DATABASE ${databaseName} FROM ${roleName}`);
    await admin.$executeRawUnsafe(`DROP ROLE IF EXISTS ${roleName}`);
    await admin.$disconnect();
  });

  it("inherits organization isolation from Question to QuestionVersion", async () => {
    const suffix = Date.now().toString();
    const userId = `rls-qv-user-${suffix}`;
    const orgA = `rls-qv-org-a-${suffix}`;
    const orgB = `rls-qv-org-b-${suffix}`;
    const questionA = `rls-qv-question-a-${suffix}`;
    const questionB = `rls-qv-question-b-${suffix}`;
    const versionA = `rls-qv-version-a-${suffix}`;
    const versionB = `rls-qv-version-b-${suffix}`;
    const parentPolicy = "question_version_parent_org_integration";
    const childPolicy = "question_version_org_integration";

    await admin.user.create({ data: { id: userId, email: `rls-qv-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Question Version" } });
    await admin.organization.createMany({ data: [
      { id: orgA, name: "Question Version A", slug: `rls-qv-a-${suffix}` },
      { id: orgB, name: "Question Version B", slug: `rls-qv-b-${suffix}` },
    ] });
    await admin.question.createMany({ data: [
      { id: questionA, ownerType: "ORGANIZATION", organizationId: orgA, createdById: userId, type: "MCQ_SINGLE" },
      { id: questionB, ownerType: "ORGANIZATION", organizationId: orgB, createdById: userId, type: "MCQ_SINGLE" },
    ] });
    await admin.questionVersion.createMany({ data: [
      { id: versionA, questionId: questionA, version: 1, stem: { text: "Tenant A stem" } },
      { id: versionB, questionId: questionB, version: 1, stem: { text: "Tenant B stem" } },
    ] });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "Question" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Question" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${parentPolicy}" ON "Question"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe('ALTER TABLE "QuestionVersion" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "QuestionVersion" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${childPolicy}" ON "QuestionVersion"
        USING (EXISTS (
          SELECT 1 FROM "Question" q
          WHERE q.id = "QuestionVersion"."questionId"
            AND q."organizationId" = current_setting('app.current_organization_id', true)
        ))
        WITH CHECK (EXISTS (
          SELECT 1 FROM "Question" q
          WHERE q.id = "QuestionVersion"."questionId"
            AND q."organizationId" = current_setting('app.current_organization_id', true)
        ))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Question", "QuestionVersion" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "QuestionVersion" WHERE id IN (${versionA}, ${versionB}) ORDER BY id
        `;
        expect(rows).toEqual([{ id: versionA }]);
      });
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const ownVersion = `rls-qv-own-write-${suffix}`;
        await tx.$executeRaw`
          INSERT INTO "QuestionVersion" ("id", "questionId", "version", "stem")
          VALUES (${ownVersion}, ${questionA}, 2, '{"text":"Tenant A write"}'::jsonb)
        `;
        const hiddenUpdate = await tx.$executeRaw`
          UPDATE "QuestionVersion" SET stem = '{"text":"unauthorized"}'::jsonb WHERE id = ${versionB}
        `;
        const hiddenDelete = await tx.$executeRaw`
          DELETE FROM "QuestionVersion" WHERE id = ${versionB}
        `;
        expect(hiddenUpdate).toBe(0);
        expect(hiddenDelete).toBe(0);
        await tx.$executeRaw`DELETE FROM "QuestionVersion" WHERE id = ${ownVersion}`;
      });
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          UPDATE "QuestionVersion" SET "questionId" = ${questionB} WHERE id = ${versionA}
        `;
      })).rejects.toThrow();
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgB}, true)`;
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "QuestionVersion" WHERE id IN (${versionA}, ${versionB}) ORDER BY id
        `;
        expect(rows).toEqual([{ id: versionB }]);
      });
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "QuestionVersion" ("id", "questionId", "version", "stem")
          VALUES (${`rls-qv-cross-write-${suffix}`}, ${questionB}, 2, '{"text":"cross tenant"}'::jsonb)
        `;
      })).rejects.toThrow();
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "QuestionVersion"`;
        expect(rows).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${childPolicy}" ON "QuestionVersion"`);
      await admin.$executeRawUnsafe('ALTER TABLE "QuestionVersion" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "QuestionVersion" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${parentPolicy}" ON "Question"`);
      await admin.$executeRawUnsafe('ALTER TABLE "Question" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "Question" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "Question", "QuestionVersion" FROM ${roleName}`);
      await admin.questionVersion.deleteMany({ where: { id: { in: [versionA, versionB] } } });
      await admin.question.deleteMany({ where: { id: { in: [questionA, questionB] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
      await admin.user.delete({ where: { id: userId } });
    }
  });

  it("inherits organization isolation from TestAssignment to its recipients", async () => {
    const suffix = Date.now().toString();
    const userA = `rls-recipient-user-a-${suffix}`;
    const userB = `rls-recipient-user-b-${suffix}`;
    const orgA = `rls-recipient-org-a-${suffix}`;
    const orgB = `rls-recipient-org-b-${suffix}`;
    const testA = `rls-recipient-test-a-${suffix}`;
    const testB = `rls-recipient-test-b-${suffix}`;
    const versionA = `rls-recipient-version-a-${suffix}`;
    const versionB = `rls-recipient-version-b-${suffix}`;
    const assignmentA = `rls-recipient-assignment-a-${suffix}`;
    const assignmentB = `rls-recipient-assignment-b-${suffix}`;
    const recipientA = `rls-recipient-a-${suffix}`;
    const recipientB = `rls-recipient-b-${suffix}`;
    const assignmentPolicy = "recipient_assignment_parent_org_integration";
    const recipientPolicy = "assignment_recipient_org_integration";

    await admin.user.createMany({ data: [
      { id: userA, email: `rls-recipient-a-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Recipient A" },
      { id: userB, email: `rls-recipient-b-${suffix}@example.test`, passwordHash: "not-a-login", firstName: "Recipient B" },
    ] });
    await admin.organization.createMany({ data: [
      { id: orgA, name: "Recipient Org A", slug: `rls-recipient-org-a-${suffix}` },
      { id: orgB, name: "Recipient Org B", slug: `rls-recipient-org-b-${suffix}` },
    ] });
    await admin.test.createMany({ data: [
      { id: testA, organizationId: orgA, createdById: userA, title: "Recipient test A" },
      { id: testB, organizationId: orgB, createdById: userB, title: "Recipient test B" },
    ] });
    await admin.testVersion.createMany({ data: [
      { id: versionA, testId: testA, version: 1, durationSecs: 1200, totalMarks: 10 },
      { id: versionB, testId: testB, version: 1, durationSecs: 1200, totalMarks: 10 },
    ] });
    await admin.testAssignment.createMany({ data: [
      { id: assignmentA, testVersionId: versionA, organizationId: orgA, assignedById: userA },
      { id: assignmentB, testVersionId: versionB, organizationId: orgB, assignedById: userB },
    ] });
    await admin.testAssignmentRecipient.createMany({ data: [
      { id: recipientA, assignmentId: assignmentA, userId: userA },
      { id: recipientB, assignmentId: assignmentB, userId: userB },
    ] });

    try {
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${assignmentPolicy}" ON "TestAssignment"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignmentRecipient" ENABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignmentRecipient" FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${recipientPolicy}" ON "TestAssignmentRecipient"
        USING (EXISTS (
          SELECT 1 FROM "TestAssignment" a
          WHERE a.id = "TestAssignmentRecipient"."assignmentId"
            AND a."organizationId" = current_setting('app.current_organization_id', true)
        ))
        WITH CHECK (EXISTS (
          SELECT 1 FROM "TestAssignment" a
          WHERE a.id = "TestAssignmentRecipient"."assignmentId"
            AND a."organizationId" = current_setting('app.current_organization_id', true)
        ))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "TestAssignment", "TestAssignmentRecipient" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "TestAssignmentRecipient" WHERE id IN (${recipientA}, ${recipientB}) ORDER BY id
        `;
        expect(rows).toEqual([{ id: recipientA }]);
      });
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const ownRecipient = `rls-recipient-own-write-${suffix}`;
        await tx.$executeRaw`
          INSERT INTO "TestAssignmentRecipient" ("id", "assignmentId", "userId")
          VALUES (${ownRecipient}, ${assignmentA}, ${userB})
        `;
        const hiddenUpdate = await tx.$executeRaw`
          UPDATE "TestAssignmentRecipient" SET "userId" = ${userA} WHERE id = ${recipientB}
        `;
        const hiddenDelete = await tx.$executeRaw`
          DELETE FROM "TestAssignmentRecipient" WHERE id = ${recipientB}
        `;
        expect(hiddenUpdate).toBe(0);
        expect(hiddenDelete).toBe(0);
        await tx.$executeRaw`DELETE FROM "TestAssignmentRecipient" WHERE id = ${ownRecipient}`;
      });
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          UPDATE "TestAssignmentRecipient" SET "assignmentId" = ${assignmentB} WHERE id = ${recipientA}
        `;
      })).rejects.toThrow();
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgB}, true)`;
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "TestAssignmentRecipient" WHERE id IN (${recipientA}, ${recipientB}) ORDER BY id
        `;
        expect(rows).toEqual([{ id: recipientB }]);
      });
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestAssignmentRecipient" ("id", "assignmentId", "userId")
          VALUES (${`rls-recipient-cross-write-${suffix}`}, ${assignmentB}, ${userB})
        `;
      })).rejects.toThrow();
      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "TestAssignmentRecipient"`;
        expect(rows).toEqual([]);
      });
    } finally {
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${recipientPolicy}" ON "TestAssignmentRecipient"`);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignmentRecipient" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignmentRecipient" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${assignmentPolicy}" ON "TestAssignment"`);
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" NO FORCE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe('ALTER TABLE "TestAssignment" DISABLE ROW LEVEL SECURITY');
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "TestAssignment", "TestAssignmentRecipient" FROM ${roleName}`);
      await admin.testAssignmentRecipient.deleteMany({ where: { id: { in: [recipientA, recipientB] } } });
      await admin.testAssignment.deleteMany({ where: { id: { in: [assignmentA, assignmentB] } } });
      await admin.testVersion.deleteMany({ where: { id: { in: [versionA, versionB] } } });
      await admin.test.deleteMany({ where: { id: { in: [testA, testB] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
      await admin.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    }
  });
});
