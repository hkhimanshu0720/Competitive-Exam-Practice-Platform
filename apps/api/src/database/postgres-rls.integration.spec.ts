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
    expect(outside[0].tenant).toBeNull();
  });

});
