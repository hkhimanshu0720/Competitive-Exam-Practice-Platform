import { BadRequestException } from "@nestjs/common";
import { TestsService } from "./tests.service";

function createPrisma(models: Record<string, any>) {
  const tx = models;
  return {
    tx,
    withOrganizationContext: jest.fn((organizationId: string, work: (client: typeof tx) => Promise<unknown>) => {
      if (!organizationId) throw new Error("organization context is required");
      return work(tx);
    }),
  };
}

describe("TestsService organization boundaries", () => {
  it("rejects question IDs that are not approved and owned by or shared with the organization", async () => {
    const prisma = createPrisma({
      question: { findMany: jest.fn().mockResolvedValue([]) },
      test: { create: jest.fn() },
    });
    const service = new TestsService(prisma as any);

    await expect(service.create("organization-a", "faculty-1", {
      title: "Mock test", durationSecs: 1800,
      sections: [{ title: "Section 1", position: 1, questions: [{ questionId: "foreign-question", position: 1 }] }],
    } as any)).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(prisma.tx.question.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ["foreign-question"] }, status: "APPROVED",
        OR: [{ ownerType: "PLATFORM" }, { ownerType: "ORGANIZATION", organizationId: "organization-a" }] },
    }));
    expect(prisma.tx.test.create).not.toHaveBeenCalled();
  });

  it("only assigns tests to student memberships in the same organization", async () => {
    const prisma = createPrisma({
      test: { findFirst: jest.fn().mockResolvedValue({ id: "test-1", versions: [{ id: "version-1" }] }) },
      membership: { findMany: jest.fn().mockResolvedValue([]) },
      testAssignment: { create: jest.fn() },
    });
    const service = new TestsService(prisma as any);

    await expect(service.assign("test-1", "organization-a", "admin-1", {
      assignToAllStudents: false, studentIds: ["student-from-other-org"],
    } as any)).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(prisma.tx.test.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "test-1", organizationId: "organization-a", status: "PUBLISHED" },
    }));
    expect(prisma.tx.membership.findMany).toHaveBeenCalledWith({
      where: { organizationId: "organization-a", role: "STUDENT", userId: { in: ["student-from-other-org"] } },
      select: { userId: true },
    });
    expect(prisma.tx.testAssignment.create).not.toHaveBeenCalled();
  });
});
