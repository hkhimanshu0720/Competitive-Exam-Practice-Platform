import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class OrganizationMembershipGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId = request.user?.id as string | undefined;
    const organizationId = request.headers?.["x-organization-id"] as string | undefined;
    if (!userId) throw new UnauthorizedException("Authentication required");
    if (!organizationId) throw new ForbiddenException("X-Organization-Id header is required");

    const membership = await this.prisma.withUserContext(userId, tx => tx.membership.findFirst({
      where: { userId, organizationId, organization: { status: "ACTIVE" } },
      select: { id: true, role: true, organizationId: true },
    }));
    if (!membership) throw new ForbiddenException("You are not a member of this organization");
    request.organization = { id: membership.organizationId, role: membership.role };
    return true;
  }
}
