import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDatabase = databaseUrl ? describe : describe.skip;

describeIfDatabase("nested test-content PostgreSQL row-level security", () => {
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
    await admin.$executeRawUnsafe(`GRANT CONNECT ON DATABASE ${(new URL(databaseUrl!)).pathname.slice(1)} TO ${roleName}`);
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

  it("propagates tenant isolation through TestVersion, TestSection, and TestQuestion", async () => {
    const suffix = Date.now().toString();
    const orgA = `rls-content-org-a-${suffix}`;
    const orgB = `rls-content-org-b-${suffix}`;
    const testA = `rls-content-test-a-${suffix}`;
    const testB = `rls-content-test-b-${suffix}`;
    const versionA = `rls-content-version-a-${suffix}`;
    const versionB = `rls-content-version-b-${suffix}`;
    const sectionA = `rls-content-section-a-${suffix}`;
    const sectionB = `rls-content-section-b-${suffix}`;
    const questionA = `rls-content-question-a-${suffix}`;
    const questionB = `rls-content-question-b-${suffix}`;
    const tables = ["Test", "TestVersion", "TestSection", "TestQuestion"];
    const policies = [
      "test_content_test_org_integration",
      "test_content_version_org_integration",
      "test_content_section_org_integration",
      "test_content_question_org_integration",
    ];

    await admin.organization.createMany({ data: [
      { id: orgA, name: "RLS Content Org A", slug: `rls-content-a-${suffix}` },
      { id: orgB, name: "RLS Content Org B", slug: `rls-content-b-${suffix}` },
    ] });
    await admin.test.createMany({ data: [
      { id: testA, organizationId: orgA, createdById: "rls-content-creator", title: "Tenant A content" },
      { id: testB, organizationId: orgB, createdById: "rls-content-creator", title: "Tenant B content" },
    ] });
    await admin.testVersion.createMany({ data: [
      { id: versionA, testId: testA, version: 1, durationSecs: 1800, totalMarks: 10 },
      { id: versionB, testId: testB, version: 1, durationSecs: 1800, totalMarks: 10 },
    ] });
    await admin.testSection.createMany({ data: [
      { id: sectionA, testVersionId: versionA, title: "A section", position: 1 },
      { id: sectionB, testVersionId: versionB, title: "B section", position: 1 },
    ] });
    await admin.testQuestion.createMany({ data: [
      { id: questionA, sectionId: sectionA, questionId: `question-a-${suffix}`, questionVersionId: `question-version-a-${suffix}`, position: 1, marks: 1 },
      { id: questionB, sectionId: sectionB, questionId: `question-b-${suffix}`, questionVersionId: `question-version-b-${suffix}`, position: 1, marks: 1 },
    ] });

    try {
      for (const table of tables) {
        await admin.$executeRawUnsafe(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
        await admin.$executeRawUnsafe(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
      }
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policies[0]}" ON "Test"
        USING ("organizationId" = current_setting('app.current_organization_id', true))
        WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true))
      `);
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policies[1]}" ON "TestVersion"
        USING (EXISTS (
          SELECT 1 FROM "Test" t
          WHERE t.id = "TestVersion"."testId"
            AND t."organizationId" = current_setting('app.current_organization_id', true)
        ))
        WITH CHECK (EXISTS (
          SELECT 1 FROM "Test" t
          WHERE t.id = "TestVersion"."testId"
            AND t."organizationId" = current_setting('app.current_organization_id', true)
        ))
      `);
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policies[2]}" ON "TestSection"
        USING (EXISTS (
          SELECT 1 FROM "TestVersion" v
          JOIN "Test" t ON t.id = v."testId"
          WHERE v.id = "TestSection"."testVersionId"
            AND t."organizationId" = current_setting('app.current_organization_id', true)
        ))
        WITH CHECK (EXISTS (
          SELECT 1 FROM "TestVersion" v
          JOIN "Test" t ON t.id = v."testId"
          WHERE v.id = "TestSection"."testVersionId"
            AND t."organizationId" = current_setting('app.current_organization_id', true)
        ))
      `);
      await admin.$executeRawUnsafe(`
        CREATE POLICY "${policies[3]}" ON "TestQuestion"
        USING (EXISTS (
          SELECT 1 FROM "TestSection" s
          JOIN "TestVersion" v ON v.id = s."testVersionId"
          JOIN "Test" t ON t.id = v."testId"
          WHERE s.id = "TestQuestion"."sectionId"
            AND t."organizationId" = current_setting('app.current_organization_id', true)
        ))
        WITH CHECK (EXISTS (
          SELECT 1 FROM "TestSection" s
          JOIN "TestVersion" v ON v.id = s."testVersionId"
          JOIN "Test" t ON t.id = v."testId"
          WHERE s.id = "TestQuestion"."sectionId"
            AND t."organizationId" = current_setting('app.current_organization_id', true)
        ))
      `);
      await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Test", "TestVersion", "TestSection", "TestQuestion" TO ${roleName}`);

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        const tests = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Test" WHERE id IN (${testA}, ${testB}) ORDER BY id`;
        const versions = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "TestVersion" WHERE id IN (${versionA}, ${versionB}) ORDER BY id`;
        const sections = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "TestSection" WHERE id IN (${sectionA}, ${sectionB}) ORDER BY id`;
        const questions = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "TestQuestion" WHERE id IN (${questionA}, ${questionB}) ORDER BY id`;
        expect(tests).toEqual([{ id: testA }]);
        expect(versions).toEqual([{ id: versionA }]);
        expect(sections).toEqual([{ id: sectionA }]);
        expect(questions).toEqual([{ id: questionA }]);
      });

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestVersion" ("id", "testId", "version", "durationSecs", "totalMarks")
          VALUES (${`rls-content-own-version-${suffix}`}, ${testA}, 2, 1800, 10)
        `;
        await tx.$executeRaw`
          INSERT INTO "TestSection" ("id", "testVersionId", "title", "position")
          VALUES (${`rls-content-own-section-${suffix}`}, ${versionA}, 'A write section', 2)
        `;
        await tx.$executeRaw`
          INSERT INTO "TestQuestion" ("id", "sectionId", "questionId", "questionVersionId", "position", "marks", "negativeMarks")
          VALUES (${`rls-content-own-question-${suffix}`}, ${sectionA}, 'question-own-${suffix}', 'question-version-own-${suffix}', 2, 1, 0)
        `;
        const hiddenVersionUpdate = await tx.$executeRaw`UPDATE "TestVersion" SET "durationSecs" = 1 WHERE id = ${versionB}`;
        const hiddenSectionUpdate = await tx.$executeRaw`UPDATE "TestSection" SET title = 'tampered' WHERE id = ${sectionB}`;
        const hiddenQuestionUpdate = await tx.$executeRaw`UPDATE "TestQuestion" SET position = 99 WHERE id = ${questionB}`;
        const hiddenVersionDelete = await tx.$executeRaw`DELETE FROM "TestVersion" WHERE id = ${versionB}`;
        const hiddenSectionDelete = await tx.$executeRaw`DELETE FROM "TestSection" WHERE id = ${sectionB}`;
        const hiddenQuestionDelete = await tx.$executeRaw`DELETE FROM "TestQuestion" WHERE id = ${questionB}`;
        expect([hiddenVersionUpdate, hiddenSectionUpdate, hiddenQuestionUpdate]).toEqual([0, 0, 0]);
        expect([hiddenVersionDelete, hiddenSectionDelete, hiddenQuestionDelete]).toEqual([0, 0, 0]);
        await tx.$executeRaw`DELETE FROM "TestQuestion" WHERE id = ${`rls-content-own-question-${suffix}`}`;
        await tx.$executeRaw`DELETE FROM "TestSection" WHERE id = ${`rls-content-own-section-${suffix}`}`;
        await tx.$executeRaw`DELETE FROM "TestVersion" WHERE id = ${`rls-content-own-version-${suffix}`}`;
      });

      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestVersion" ("id", "testId", "version", "durationSecs", "totalMarks")
          VALUES (${`rls-content-cross-version-${suffix}`}, ${testB}, 2, 1800, 10)
        `;
      })).rejects.toThrow();
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestSection" ("id", "testVersionId", "title", "position")
          VALUES (${`rls-content-cross-section-${suffix}`}, ${versionB}, 'Cross tenant', 2)
        `;
      })).rejects.toThrow();
      await expect(app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgA}, true)`;
        await tx.$executeRaw`
          INSERT INTO "TestQuestion" ("id", "sectionId", "questionId", "questionVersionId", "position", "marks", "negativeMarks")
          VALUES (${`rls-content-cross-question-${suffix}`}, ${sectionB}, 'question-cross-${suffix}', 'question-version-cross-${suffix}', 2, 1, 0)
        `;
      })).rejects.toThrow();

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgB}, true)`;
        const versions = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "TestVersion" WHERE id IN (${versionA}, ${versionB}) ORDER BY id`;
        const sections = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "TestSection" WHERE id IN (${sectionA}, ${sectionB}) ORDER BY id`;
        const questions = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "TestQuestion" WHERE id IN (${questionA}, ${questionB}) ORDER BY id`;
        expect(versions).toEqual([{ id: versionB }]);
        expect(sections).toEqual([{ id: sectionB }]);
        expect(questions).toEqual([{ id: questionB }]);
      });

      await app.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
        for (const table of ["TestVersion", "TestSection", "TestQuestion"]) {
          const rows = await tx.$queryRawUnsafe<Array<{ id: string }>>(`SELECT id FROM "${table}"`);
          expect(rows).toEqual([]);
        }
      });
    } finally {
      for (let index = 0; index < tables.length; index++) {
        await admin.$executeRawUnsafe(`DROP POLICY IF EXISTS "${policies[index]}" ON "${tables[index]}"`);
        await admin.$executeRawUnsafe(`ALTER TABLE "${tables[index]}" NO FORCE ROW LEVEL SECURITY`);
        await admin.$executeRawUnsafe(`ALTER TABLE "${tables[index]}" DISABLE ROW LEVEL SECURITY`);
      }
      await admin.$executeRawUnsafe(`REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "Test", "TestVersion", "TestSection", "TestQuestion" FROM ${roleName}`);
      await admin.testQuestion.deleteMany({ where: { id: { in: [questionA, questionB] } } });
      await admin.testSection.deleteMany({ where: { id: { in: [sectionA, sectionB] } } });
      await admin.testVersion.deleteMany({ where: { id: { in: [versionA, versionB] } } });
      await admin.test.deleteMany({ where: { id: { in: [testA, testB] } } });
      await admin.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
    }
  });
});
