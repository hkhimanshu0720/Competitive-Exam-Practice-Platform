import { SetMetadata } from "@nestjs/common";
import { MembershipRole } from "@prisma/client";

export const ORGANIZATION_ROLES_KEY = "organization_roles";
export const OrganizationRoles = (...roles: MembershipRole[]) => SetMetadata(ORGANIZATION_ROLES_KEY, roles);
