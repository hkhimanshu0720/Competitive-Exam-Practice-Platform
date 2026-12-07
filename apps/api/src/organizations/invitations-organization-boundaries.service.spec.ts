import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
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


describe("InvitationsService invitation acceptance bootstrap", () => {
  const { createHash } = require("node:crypto") as typeof import("node:crypto");
  const token = "high-entropy-invitation-token";
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const invitation = {
    id: "invitation-1", tokenHash, email: "student@example.com", role: "STUDENT",
    organizationId: "organization-a", status: "PENDING" as const,
    expiresAt: new Date(Date.now() + 60_000),
    organization: { id: "organization-a", name: "Institute A", status: "ACTIVE" },
  };

  function setup(invite: typeof invitation | null = invitation, email = "student@example.com") {
    const tx = {
      invitation: {
        findUnique: jest.fn().mockResolvedValue(invite),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      membership: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: "membership-1" }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: "user-1", email, status: "ACTIVE" }) },
      withInvitationTokenContext: jest.fn(async (userId: string, hash: string, work: (client: typeof tx) => Promise<unknown>) => {
        expect(userId).toBe("user-1");
        expect(hash).toBe(tokenHash);
        return work(tx);
      }),
    };
    return { prisma, tx, service: new InvitationsService(prisma as any) };
  }

  it("discovers the invitation using user and token-hash context, then claims it within organization context", async () => {
    const { prisma, tx, service } = setup();

    await expect(service.accept("user-1", token)).resolves.toEqual({
      organizationId: "organization-a", organizationName: "Institute A", role: "STUDENT",
    });

    expect(prisma.withInvitationTokenContext).toHaveBeenCalledWith("user-1", tokenHash, expect.any(Function));
    expect(tx.invitation.findUnique).toHaveBeenCalledWith({
      where: { tokenHash }, include: { organization: true },
    });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.membership.findUnique).toHaveBeenCalledWith({
      where: { userId_organizationId: { userId: "user-1", organizationId: "organization-a" } },
    });
    expect(tx.invitation.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "invitation-1", status: "PENDING", expiresAt: expect.any(Object) },
    }));
    expect(tx.membership.create).toHaveBeenCalledWith({
      data: { userId: "user-1", organizationId: "organization-a", role: "STUDENT" },
    });
  });

  it("does not claim or create membership when the token does not resolve an invitation", async () => {
    const { tx, service } = setup(null);

    await expect(service.accept("user-1", token)).rejects.toBeInstanceOf(NotFoundException);

    expect(tx.invitation.updateMany).not.toHaveBeenCalled();
    expect(tx.membership.create).not.toHaveBeenCalled();
  });

  it("does not expose or claim an invitation for a different email address", async () => {
    const { tx, service } = setup(invitation, "other@example.com");

    await expect(service.accept("user-1", token)).rejects.toBeInstanceOf(ForbiddenException);

    expect(tx.invitation.updateMany).not.toHaveBeenCalled();
    expect(tx.membership.create).not.toHaveBeenCalled();
  });
});
