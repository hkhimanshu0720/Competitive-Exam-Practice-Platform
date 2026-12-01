import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { OrganizationsController } from "./organizations.controller";
import { OrganizationsService } from "./organizations.service";
import { OrganizationMembershipGuard } from "./organization-membership.guard";

@Module({ imports: [AuthModule], controllers: [OrganizationsController], providers: [OrganizationsService, OrganizationMembershipGuard], exports: [OrganizationsService, OrganizationMembershipGuard] })
export class OrganizationsModule {}
