import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { MembershipRole } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { OrganizationMembershipGuard } from "../organizations/organization-membership.guard";
import { OrganizationRoleGuard } from "../organizations/organization-role.guard";
import { OrganizationRoles } from "../organizations/organization-roles.decorator";
import { CreateTestDto } from "./dto/create-test.dto";
import { CreateTestAssignmentDto } from "./dto/create-test-assignment.dto";
import { TestsService } from "./tests.service";

@Controller("tests")
@UseGuards(JwtAuthGuard, OrganizationMembershipGuard)
export class TestsController {
  constructor(private readonly tests: TestsService) {}
  @Post() @UseGuards(OrganizationRoleGuard) @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  create(@Req() req: { user: { id: string }; organization: { id: string } }, @Body() dto: CreateTestDto) { return this.tests.create(req.organization.id, req.user.id, dto); }
  @Get("available") @UseGuards(OrganizationRoleGuard) @OrganizationRoles(MembershipRole.STUDENT)
  available(@Req() req: { organization: { id: string } }) { return this.tests.listPublishedForStudents(req.organization.id); }
  @Get("assigned") @UseGuards(OrganizationRoleGuard) @OrganizationRoles(MembershipRole.STUDENT)
  assigned(@Req() req: { user: { id: string }; organization: { id: string } }) { return this.tests.listAssignedToStudent(req.organization.id, req.user.id); }

  @Get() @UseGuards(OrganizationRoleGuard) @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  list(@Req() req: { organization: { id: string } }) { return this.tests.list(req.organization.id); }

  @Post(":id/assign") @UseGuards(OrganizationRoleGuard) @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  assign(@Param("id") id: string, @Req() req: { user: { id: string }; organization: { id: string } }, @Body() dto: CreateTestAssignmentDto) {
    return this.tests.assign(id, req.organization.id, req.user.id, dto);
  }
  @Get("assignments") @UseGuards(OrganizationRoleGuard) @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  assignments(@Req() req: { organization: { id: string } }) { return this.tests.listAssignments(req.organization.id); }

  @Post(":id/publish") @UseGuards(OrganizationRoleGuard) @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN)
  publish(@Param("id") id: string, @Req() req: { organization: { id: string } }) { return this.tests.publish(id, req.organization.id); }
}
