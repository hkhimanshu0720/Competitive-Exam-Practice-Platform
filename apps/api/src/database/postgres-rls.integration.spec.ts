import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDatabase = databaseUrl ? describe : describe.skip;

describeIfDatabase("PostgreSQL row-level security integration", () => {
  const prisma = new PrismaClient();

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("isolates tenant reads and writes and denies access without tenant context", async () => {
    await prisma.$transaction(async tx => {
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
    });
  });
});
