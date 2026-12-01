import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CreateOrganizationDto } from "./dto/create-organization.dto";
import { OrganizationsService } from "./organizations.service";

@Controller("organizations")
@UseGuards(JwtAuthGuard)
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post()
  create(@Req() request: { user: { id: string } }, @Body() dto: CreateOrganizationDto) {
    return this.organizations.create(request.user.id, dto.name);
  }

  @Get("me")
  listMine(@Req() request: { user: { id: string } }) {
    return this.organizations.listForUser(request.user.id);
  }
}
