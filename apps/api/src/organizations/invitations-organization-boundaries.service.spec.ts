import { ConflictException } from "@nestjs/common";
import { InvitationsService } from "./invitations.service";

describe("InvitationsService organization boundaries", () => {
  function setup(existingUser: { id: string } | null = null) {
    const tx = {
      membership: { findUnique: jest.fn().mockResolvedValue(null) },
      invitation: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: "invitation-1" }),
      },
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(existingUser) },
      tx,
      withOrganizationContext: jest.fn((organizationId: string, work: (client: typeof tx) => Promise<unknown>) => {
        if (!organizationId) throw new Error("organization context is required");
        return work(tx);
      }),
    };
    return { prisma, tx, service: new InvitationsService(prisma as any) };
  }

  it("runs membership checks and invitation creation in the selected organization's transaction", async () => {
    const { prisma, tx, service } = setup({ id: "user-1" });

    const result = await service.create("organization-a", "admin-1", "student@example.com", "STUDENT");

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: "student@example.com" }, select: { id: true },
    });
    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(tx.membership.findUnique).toHaveBeenCalledWith({
      where: { userId_organizationId: { userId: "user-1", organizationId: "organization-a" } },
    });
    expect(tx.invitation.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organizationId: "organization-a", email: "student@example.com", status: "PENDING" }),
    }));
    expect(tx.invitation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ organizationId: "organization-a", invitedById: "admin-1", email: "student@example.com" }),
    }));
    expect(result).toMatchObject({ email: "student@example.com", role: "STUDENT" });
    expect(typeof result.invitationToken).toBe("string");
  });

  it("does not create a duplicate membership invitation", async () => {
    const { prisma, tx, service } = setup({ id: "user-1" });
    tx.membership.findUnique.mockResolvedValue({ id: "membership-1" });

    await expect(service.create("organization-a", "admin-1", "student@example.com", "STUDENT"))
      .rejects.toBeInstanceOf(ConflictException);

    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(tx.invitation.create).not.toHaveBeenCalled();
  });

  it("does not create a second pending invitation", async () => {
    const { tx, service } = setup();
    tx.invitation.findFirst.mockResolvedValue({ id: "pending-invitation" });

    await expect(service.create("organization-a", "admin-1", "student@example.com", "STUDENT"))
      .rejects.toBeInstanceOf(ConflictException);

    expect(tx.invitation.create).not.toHaveBeenCalled();
  });
});
