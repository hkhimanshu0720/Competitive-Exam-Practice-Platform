import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { QuestionsService } from "./questions.service";

function createPrisma(question: Record<string, jest.Mock>) {
  const tx = { question };
  return {
    tx,
    withOrganizationContext: jest.fn((organizationId: string, work: (client: typeof tx) => Promise<unknown>) => {
      if (!organizationId) throw new Error("organization context is required");
      return work(tx);
    }),
  };
}

describe("QuestionsService organization boundaries", () => {
  it("runs review submission inside the verified organization's transaction", async () => {
    const prisma = createPrisma({ findFirst: jest.fn().mockResolvedValue(null), update: jest.fn() });
    const service = new QuestionsService(prisma as any);

    await expect(service.submitForReview("question-1", "organization-a", "faculty-1"))
      .rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(prisma.tx.question.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "question-1", organizationId: "organization-a", ownerType: "ORGANIZATION" },
    }));
    expect(prisma.tx.question.update).not.toHaveBeenCalled();
  });

  it("prevents a faculty member from submitting another creator's question", async () => {
    const prisma = createPrisma({
      findFirst: jest.fn().mockResolvedValue({ id: "question-1", createdById: "other-user", status: "DRAFT" }),
      update: jest.fn(),
    });
    const service = new QuestionsService(prisma as any);

    await expect(service.submitForReview("question-1", "organization-a", "faculty-1"))
      .rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(prisma.tx.question.update).not.toHaveBeenCalled();
  });

  it("scopes approval and update to the same organization transaction", async () => {
    const prisma = createPrisma({
      findFirst: jest.fn().mockResolvedValue({ id: "question-1" }),
      update: jest.fn().mockResolvedValue({ id: "question-1", status: "APPROVED" }),
    });
    const service = new QuestionsService(prisma as any);

    await expect(service.review("question-1", "organization-a", true))
      .resolves.toEqual({ id: "question-1", status: "APPROVED" });

    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(prisma.tx.question.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "question-1", organizationId: "organization-a", ownerType: "ORGANIZATION", status: "IN_REVIEW" },
    }));
    expect(prisma.tx.question.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "question-1" }, data: { status: "APPROVED" },
    }));
  });
});
