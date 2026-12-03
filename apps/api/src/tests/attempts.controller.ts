import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { MembershipRole } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { OrganizationMembershipGuard } from "../organizations/organization-membership.guard";
import { OrganizationRoleGuard } from "../organizations/organization-role.guard";
import { OrganizationRoles } from "../organizations/organization-roles.decorator";
import { SaveAnswerDto } from "./dto/save-answer.dto";
import { AttemptsService } from "./attempts.service";

@Controller("tests")
@UseGuards(JwtAuthGuard, OrganizationMembershipGuard, OrganizationRoleGuard)
@OrganizationRoles(MembershipRole.STUDENT)
export class AttemptsController {
  constructor(private readonly attempts: AttemptsService) {}
  @Post("assignments/:assignmentId/start") startAssigned(@Param("assignmentId") id: string, @Req() req: { user: { id: string }; organization: { id: string } }) { return this.attempts.startAssigned(id, req.organization.id, req.user.id); }
  @Post(":testId/attempts") start(@Param("testId") testId: string, @Req() req: { user: { id: string }; organization: { id: string } }) { return this.attempts.start(testId, req.organization.id, req.user.id); }
  @Get("attempts/:attemptId") get(@Param("attemptId") id: string, @Req() req: { user: { id: string }; organization: { id: string } }) { return this.attempts.getAttempt(id, req.user.id, req.organization.id); }
  @Post("attempts/:attemptId/answers") save(@Param("attemptId") id: string, @Req() req: { user: { id: string }; organization: { id: string } }, @Body() dto: SaveAnswerDto) { return this.attempts.save(id, req.user.id, dto, req.organization.id); }
  @Post("attempts/:attemptId/submit") submit(@Param("attemptId") id: string, @Req() req: { user: { id: string }; organization: { id: string } }) { return this.attempts.submit(id, req.user.id, req.organization.id); }
}
