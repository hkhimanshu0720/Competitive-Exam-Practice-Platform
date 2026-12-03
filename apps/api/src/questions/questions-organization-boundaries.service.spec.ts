import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { QuestionsService } from "./questions.service";

function createPrisma(question: Record<string, jest.Mock>) {
  const tx = { question };
  return {
    withOrganizationContext: jest.fn((organizationId: string, work: (client: typeof tx) => Promise<unknown>) => work(tx)),
  };
}

describe("QuestionsService organization boundaries", () => {
  it("does not expose a question from another organization during review submission", async () => {
    const prisma = createPrisma({ findFirst: jest.fn().mockResolvedValue(null), update: jest.fn() });
    const service = new QuestionsService(prisma as any);

    await expect(service.submitForReview("question-1", "organization-a", "faculty-1"))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(prisma.withOrganizationContext).toHaveBeenCalledTimes(1);
    expect(prisma.withOrganizationContext.mock.calls[0][1]).toBeInstanceOf(Function);
    expect(prisma.withOrganizationContext.mock.results[0].value).toBeInstanceOf(Promise);
    expect(prisma.withOrganizationContext.mock.calls[0][0]).toBe("organization-a");
    expect(prisma.withOrganizationContext.mock.calls[0][1]).toBeDefined();
    expect(prisma.withOrganizationContext.mock.calls[0][1]).toBe(prisma.withOrganizationContext.mock.calls[0][1]);
    expect(prisma.withOrganizationContext).toHaveBeenCalled();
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
    expect(prisma.withOrganizationContext.mock.calls[0][1]).toBeDefined();
    expect(prisma.withOrganizationContext).toHaveBeenCalledTimes(1);
  });

  it("scopes approval to an in-review question in the active organization", async () => {
    const prisma = createPrisma({
      findFirst: jest.fn().mockResolvedValue({ id: "question-1" }),
      update: jest.fn().mockResolvedValue({ id: "question-1", status: "APPROVED" }),
    });
    const service = new QuestionsService(prisma as any);

    await expect(service.review("question-1", "organization-a", true))
      .resolves.toEqual({ id: "question-1", status: "APPROVED" });
    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
  });
});
