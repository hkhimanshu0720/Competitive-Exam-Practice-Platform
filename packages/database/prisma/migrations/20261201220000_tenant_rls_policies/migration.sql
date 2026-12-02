-- Tenant policies for organization-owned content.
-- Do not apply until every tenant-scoped request sets app.current_organization_id
-- transaction-locally, and the application DB role is neither superuser nor BYPASSRLS.

ALTER TABLE "Question" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Question" FORCE ROW LEVEL SECURITY;
CREATE POLICY "question_organization_isolation" ON "Question"
  USING (
    "ownerType" = 'PLATFORM'
    OR ("ownerType" = 'ORGANIZATION' AND "organizationId" = NULLIF(current_setting('app.current_organization_id', true), ''))
  )
  WITH CHECK (
    "ownerType" = 'PLATFORM'
    OR ("ownerType" = 'ORGANIZATION' AND "organizationId" = NULLIF(current_setting('app.current_organization_id', true), ''))
  );

ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Invitation" FORCE ROW LEVEL SECURITY;
CREATE POLICY "invitation_organization_isolation" ON "Invitation"
  USING ("organizationId" = NULLIF(current_setting('app.current_organization_id', true), ''))
  WITH CHECK ("organizationId" = NULLIF(current_setting('app.current_organization_id', true), ''));

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" FORCE ROW LEVEL SECURITY;
CREATE POLICY "audit_log_organization_isolation" ON "AuditLog"
  USING ("organizationId" IS NULL OR "organizationId" = NULLIF(current_setting('app.current_organization_id', true), ''))
  WITH CHECK ("organizationId" IS NULL OR "organizationId" = NULLIF(current_setting('app.current_organization_id', true), ''));
