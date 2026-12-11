import { MembershipRole } from "@prisma/client";
import { ORGANIZATION_ROLES_KEY } from "../organizations/organization-roles.decorator";
import { OrganizationMembershipGuard } from "../organizations/organization-membership.guard";
import { OrganizationRoleGuard } from "../organizations/organization-role.guard";
import { ResultsController } from "./results.controller";

describe("ResultsController organization analytics access", () => {
  it("requires membership and role guards for organization analytics", () => {
    const guards = Reflect.getMetadata("__guards__", ResultsController.prototype.organizationOverview);
    const roles = Reflect.getMetadata(ORGANIZATION_ROLES_KEY, ResultsController.prototype.organizationOverview);

    expect(guards).toEqual(expect.arrayContaining([OrganizationMembershipGuard, OrganizationRoleGuard]));
    expect(roles).toEqual([MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY]);
  });

  it("passes only the authenticated organization context to analytics", async () => {
    const results = { organizationOverview: jest.fn().mockResolvedValue({ totalAttempts: 0 }) };
    const controller = new ResultsController(results as any);

    await expect(controller.organizationOverview({ organization: { id: "organization-a" } }))
      .resolves.toEqual({ totalAttempts: 0 });
    expect(results.organizationOverview).toHaveBeenCalledWith("organization-a");
    expect(results.organizationOverview).not.toHaveBeenCalledWith("organization-b");
  });
});
