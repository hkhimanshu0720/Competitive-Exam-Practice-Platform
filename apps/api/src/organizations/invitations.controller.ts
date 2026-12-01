import { Body, Controller, Post, Req, UseGuards } from "@nestjs/common";
import { MembershipRole } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { OrganizationMembershipGuard } from "./organization-membership.guard";
import { OrganizationRoleGuard } from "./organization-role.guard";
import { OrganizationRoles } from "./organization-roles.decorator";
import { CreateInvitationDto } from "./dto/create-invitation.dto";
import { AcceptInvitationDto } from "./dto/accept-invitation.dto";
import { InvitationsService } from "./invitations.service";

@Controller("organizations/invitations")
@UseGuards(JwtAuthGuard)
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
  @UseGuards(OrganizationMembershipGuard, OrganizationRoleGuard)
  @OrganizationRoles(MembershipRole.INSTITUTE_ADMIN)
  create(@Req() request: { user: { id: string }; organization: { id: string } }, @Body() dto: CreateInvitationDto) {
    return this.invitations.create(request.organization.id, request.user.id, dto.email, dto.role);
  }

  @Post("accept")
  accept(@Req() request: { user: { id: string } }, @Body() dto: AcceptInvitationDto) {
    return this.invitations.accept(request.user.id, dto.token);
  }
}
