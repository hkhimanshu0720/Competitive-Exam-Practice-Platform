import { ForbiddenException } from "@nestjs/common";
import { OrganizationMembershipGuard } from "./organization-membership.guard";

describe("OrganizationMembershipGuard", () => {
  const makeContext = (request: any) => ({
    switchToHttp: () => ({ getRequest: () => request })
  }) as any;

  it("loads the active membership and attaches the trusted organization context", async () => {
    const membership = { id: "membership-1", role: "FACULTY", organizationId: "org-1" };
    const prisma: any = { membership: { findFirst: jest.fn().mockResolvedValue(membership) } };
    prisma.withUserContext = async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma);
    const guard = new OrganizationMembershipGuard(prisma as any);
    const request: any = { user: { id: "user-1" }, headers: { "x-organization-id": "org-1" } };

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(prisma.membership.findFirst).toHaveBeenCalledWith({
      where: { userId: "user-1", organizationId: "org-1", organization: { status: "ACTIVE" } },
      select: { id: true, role: true, organizationId: true }
    });
    expect(request.organization).toEqual({ id: "org-1", role: "FACULTY" });
  });

  it("rejects a request without an organization header", async () => {
    const prisma = { membership: { findFirst: jest.fn() } };
    const guard = new OrganizationMembershipGuard(prisma as any);

    await expect(guard.canActivate(makeContext({
      user: { id: "user-1" }, headers: {}
    }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.membership.findFirst).not.toHaveBeenCalled();
  });

  it("rejects users who do not belong to the requested organization", async () => {
    const prisma: any = { membership: { findFirst: jest.fn().mockResolvedValue(null) } };
    prisma.withUserContext = async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma);
    const guard = new OrganizationMembershipGuard(prisma as any);

    await expect(guard.canActivate(makeContext({
      user: { id: "outsider" }, headers: { "x-organization-id": "org-1" }
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
