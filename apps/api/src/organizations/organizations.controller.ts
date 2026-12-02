import { Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { MembershipRole } from "@prisma/client";
import { OrganizationMembershipGuard } from "./organization-membership.guard";
import { OrganizationRoleGuard } from "./organization-role.guard";
import { OrganizationRoles } from "./organization-roles.decorator";
import { CreateOrganizationDto } from "./dto/create-organization.dto";
import { OrganizationsService } from "./organizations.service";

@Controller("organizations")
@UseGuards(JwtAuthGuard)
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get("members")
  @UseGuards(OrganizationMembershipGuard, OrganizationRoleGuard)
  @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  listMembers(@Req() request: { organization: { id: string } }, @Query("page") page?: string, @Query("pageSize") pageSize?: string) {
    return this.organizations.listMembers(request.organization.id, Number(page ?? 1), Number(pageSize ?? 20));
  }

  @Post()
  create(@Req() request: { user: { id: string } }, @Body() dto: CreateOrganizationDto) {
    return this.organizations.create(request.user.id, dto.name);
  }

  @Get("me")
  listMine(@Req() request: { user: { id: string } }) {
    return this.organizations.listForUser(request.user.id);
  }
}
