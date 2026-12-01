import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { OrganizationsController } from "./organizations.controller";
import { OrganizationsService } from "./organizations.service";
import { OrganizationMembershipGuard } from "./organization-membership.guard";
import { OrganizationRoleGuard } from "./organization-role.guard";

@Module({ imports: [AuthModule], controllers: [OrganizationsController], providers: [OrganizationsService, OrganizationMembershipGuard, OrganizationRoleGuard], exports: [OrganizationsService, OrganizationMembershipGuard, OrganizationRoleGuard] })
export class OrganizationsModule {}
