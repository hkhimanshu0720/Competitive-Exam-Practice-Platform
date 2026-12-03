import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { MembershipRole } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { OrganizationMembershipGuard } from "../organizations/organization-membership.guard";
import { OrganizationRoleGuard } from "../organizations/organization-role.guard";
import { OrganizationRoles } from "../organizations/organization-roles.decorator";
import { CreateQuestionDto } from "./dto/create-question.dto";
import { QuestionsService } from "./questions.service";

@Controller("questions")
@UseGuards(JwtAuthGuard, OrganizationMembershipGuard)
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Post()
  @UseGuards(OrganizationRoleGuard)
  @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  create(@Req() req: { user: { id: string }; organization: { id: string } }, @Body() dto: CreateQuestionDto) {
    return this.questions.createOrganizationQuestion(req.user.id, req.organization.id, dto);
  }

  @Get()
  @UseGuards(OrganizationRoleGuard)
  @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  list(@Req() req: { organization: { id: string } }) {
    return this.questions.listOrganizationQuestions(req.organization.id);
  }

  @Post(":id/submit-review")
  @UseGuards(OrganizationRoleGuard)
  @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
  submit(@Param("id") id: string, @Req() req: { user: { id: string }; organization: { id: string } }) {
    return this.questions.submitForReview(id, req.organization.id, req.user.id);
  }

  @Post(":id/approve")
  @UseGuards(OrganizationRoleGuard)
  @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN)
  approve(@Param("id") id: string, @Req() req: { organization: { id: string } }) {
    return this.questions.review(id, req.organization.id, true);
  }

  @Post(":id/request-changes")
  @UseGuards(OrganizationRoleGuard)
  @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN)
  requestChanges(@Param("id") id: string, @Req() req: { organization: { id: string } }) {
    return this.questions.review(id, req.organization.id, false);
  }
}
