import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { QuestionsService } from "./questions.service";

describe("QuestionsService organization boundaries", () => {
  it("does not expose a question from another organization during review submission", async () => {
    const prisma = {
      question: { findFirst: jest.fn().mockResolvedValue(null), update: jest.fn() }
    };
    const service = new QuestionsService(prisma as any);

    await expect(service.submitForReview("question-1", "organization-a", "faculty-1"))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.question.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        id: "question-1",
        organizationId: "organization-a",
        ownerType: "ORGANIZATION"
      }
    }));
    expect(prisma.question.update).not.toHaveBeenCalled();
  });

  it("prevents a faculty member from submitting another creator's question", async () => {
    const prisma = {
      question: {
        findFirst: jest.fn().mockResolvedValue({
          id: "question-1", createdById: "other-user", status: "DRAFT"
        }),
        update: jest.fn()
      }
    };
    const service = new QuestionsService(prisma as any);

    await expect(service.submitForReview("question-1", "organization-a", "faculty-1"))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.question.update).not.toHaveBeenCalled();
  });

  it("scopes approval to an in-review question in the active organization", async () => {
    const prisma = {
      question: {
        findFirst: jest.fn().mockResolvedValue({ id: "question-1" }),
        update: jest.fn().mockResolvedValue({ id: "question-1", status: "APPROVED" })
      }
    };
    const service = new QuestionsService(prisma as any);

    await expect(service.review("question-1", "organization-a", true))
      .resolves.toEqual({ id: "question-1", status: "APPROVED" });
    expect(prisma.question.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        id: "question-1",
        organizationId: "organization-a",
        ownerType: "ORGANIZATION",
        status: "IN_REVIEW"
      }
    }));
    expect(prisma.question.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "question-1" },
      data: { status: "APPROVED" }
    }));
  });
});
