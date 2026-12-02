import { Controller, Get, Param, Query, Req, UseGuards } from "@nestjs/common";
import { MembershipRole } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { OrganizationMembershipGuard } from "../organizations/organization-membership.guard";
import { OrganizationRoleGuard } from "../organizations/organization-role.guard";
import { OrganizationRoles } from "../organizations/organization-roles.decorator";
import { ResultsService } from "./results.service";

@Controller()
@UseGuards(JwtAuthGuard)
export class ResultsController {
  constructor(private readonly results: ResultsService) {}

  @Get("results/:attemptId")
  result(@Param("attemptId") id: string, @Req() req: { user: { id: string } }) { return this.results.result(id, req.user.id); }

  @Get("students/me/dashboard")
  dashboard(@Req() req: { user: { id: string } }) { return this.results.studentDashboard(req.user.id); }

  @Get("students/me/history")
  history(@Req() req: { user: { id: string } }, @Query("limit") limit?: string) { return this.results.history(req.user.id, limit ? Number(limit) : 20); }

  @Get("organization/analytics/overview")
  @UseGuards(OrganizationMembershipGuard, OrganizationRoleGuard)
  @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  organizationOverview(@Req() req: { organization: { id: string } }) { return this.results.organizationOverview(req.organization.id); }
}
