import { MembershipRole } from "@prisma/client";
import { InvitationsController } from "./invitations.controller";
import { OrganizationsController } from "./organizations.controller";
import { OrganizationRoles, ORGANIZATION_ROLES_KEY } from "./organization-roles.decorator";
import { QuestionsController } from "../questions/questions.controller";
import { TestsController } from "../tests/tests.controller";
import { AttemptsController } from "../tests/attempts.controller";
import { ResultsController } from "../tests/results.controller";

describe("organization authorization policy metadata", () => {
  const rolesFor = (controller: any, method: string): MembershipRole[] | undefined =>
    Reflect.getMetadata(ORGANIZATION_ROLES_KEY, controller.prototype[method]) ??
    Reflect.getMetadata(ORGANIZATION_ROLES_KEY, controller);

  it("limits invitation creation to institute administrators", () => {
    expect(rolesFor(InvitationsController, "create")).toEqual([MembershipRole.INSTITUTE_ADMIN]);
  });

  it("allows institute administrators and faculty to view members", () => {
    expect(rolesFor(OrganizationsController, "listMembers")).toEqual([
      MembershipRole.INSTITUTE_ADMIN,
      MembershipRole.FACULTY,
    ]);
  });

  it("allows faculty to author questions but reserves approval for institute administrators", () => {
    expect(rolesFor(QuestionsController, "create")).toEqual([
      MembershipRole.INSTITUTE_ADMIN,
      MembershipRole.FACULTY,
    ]);
    expect(rolesFor(QuestionsController, "approve")).toEqual([MembershipRole.INSTITUTE_ADMIN]);
    expect(rolesFor(QuestionsController, "requestChanges")).toEqual([MembershipRole.INSTITUTE_ADMIN]);
  });

  it("allows faculty to create and assign tests but reserves publishing for administrators", () => {
    const authorRoles = [MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY];
    expect(rolesFor(TestsController, "create")).toEqual(authorRoles);
    expect(rolesFor(TestsController, "assign")).toEqual(authorRoles);
    expect(rolesFor(TestsController, "publish")).toEqual([MembershipRole.INSTITUTE_ADMIN]);
  });

  it("restricts student attempt routes to student memberships", () => {
    const studentRoles = [MembershipRole.STUDENT];
    for (const method of ["startAssigned", "start", "get", "save", "submit"]) {
      expect(rolesFor(AttemptsController, method)).toEqual(studentRoles);
    }
  });

  it("allows faculty and administrators to view organization analytics", () => {
    expect(rolesFor(ResultsController, "organizationOverview")).toEqual([
      MembershipRole.INSTITUTE_ADMIN,
      MembershipRole.FACULTY,
    ]);
  });
});
