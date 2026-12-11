import { ForbiddenException } from "@nestjs/common";
import { MembershipRole } from "@prisma/client";
import { Reflector } from "@nestjs/core";
import { OrganizationRoleGuard } from "./organization-role.guard";
import { ORGANIZATION_ROLES_KEY } from "./organization-roles.decorator";

describe("OrganizationRoleGuard", () => {
  const makeContext = (role?: MembershipRole) => ({
    getHandler: jest.fn(),
    getClass: jest.fn(),
    switchToHttp: () => ({ getRequest: () => ({ organization: role ? { role } : undefined }) }),
  }) as any;

  const makeGuard = (required?: MembershipRole[]) => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(required),
    } as unknown as Reflector;
    return { guard: new OrganizationRoleGuard(reflector), reflector };
  };

  it("allows a role explicitly included in the route policy", () => {
    const { guard, reflector } = makeGuard([MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY]);
    expect(guard.canActivate(makeContext(MembershipRole.FACULTY))).toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(ORGANIZATION_ROLES_KEY, expect.any(Array));
  });

  it("rejects a student from faculty-only routes", () => {
    const { guard } = makeGuard([MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY]);
    expect(() => guard.canActivate(makeContext(MembershipRole.STUDENT))).toThrow(ForbiddenException);
  });

  it("fails closed when a role-protected route has no organization membership context", () => {
    const { guard } = makeGuard([MembershipRole.INSTITUTE_ADMIN]);
    expect(() => guard.canActivate(makeContext())).toThrow(ForbiddenException);
  });

  it("allows routes without a role restriction", () => {
    const { guard } = makeGuard(undefined);
    expect(guard.canActivate(makeContext())).toBe(true);
  });
});
