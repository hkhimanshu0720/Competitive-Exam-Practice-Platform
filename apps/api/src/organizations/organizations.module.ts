import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { OrganizationsController } from "./organizations.controller";
import { InvitationsController } from "./invitations.controller";
import { OrganizationsService } from "./organizations.service";
import { InvitationsService } from "./invitations.service";
import { OrganizationMembershipGuard } from "./organization-membership.guard";
import { OrganizationRoleGuard } from "./organization-role.guard";

@Module({ imports: [AuthModule], controllers: [OrganizationsController, InvitationsController], providers: [OrganizationsService, InvitationsService, OrganizationMembershipGuard, OrganizationRoleGuard], exports: [OrganizationsService, InvitationsService, OrganizationMembershipGuard, OrganizationRoleGuard] })
export class OrganizationsModule {}
