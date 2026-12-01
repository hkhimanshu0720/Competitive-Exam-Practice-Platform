import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { MembershipRole } from "@prisma/client";
import { ORGANIZATION_ROLES_KEY } from "./organization-roles.decorator";

@Injectable()
export class OrganizationRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<MembershipRole[]>(ORGANIZATION_ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!required?.length) return true;
    const request = context.switchToHttp().getRequest();
    const role = request.organization?.role as MembershipRole | undefined;
    if (!role || !required.includes(role)) throw new ForbiddenException("Your organization role cannot perform this action");
    return true;
  }
}
