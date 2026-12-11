import { NotFoundException } from "@nestjs/common";
import { AttemptStatus } from "@prisma/client";
import { AttemptsService } from "./attempts.service";

describe("AttemptsService", () => {
  it("scopes attempt retrieval to its owner and never returns answer keys or explanations", async () => {
    const prisma = {
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-1",
          userId: "student-1",
          status: AttemptStatus.IN_PROGRESS,
          startedAt: new Date("2026-12-03T10:00:00.000Z"),
          expiresAt: new Date("2099-12-03T11:00:00.000Z"),
          submittedAt: null,
          evaluatedAt: null,
          score: null,
          testVersion: {
            test: { title: "Physics Mock" },
            durationSecs: 3600,
            sections: [{
              id: "section-1",
              title: "Mechanics",
              questions: [{ id: "test-question-1", questionId: "question-1", questionVersionId: "version-1", position: 1, marks: 4, negativeMarks: 1 }]
            }]
          },
          answers: []
        })
      },
      questionVersion: {
        findMany: jest.fn().mockResolvedValue([{
          id: "version-1",
          stem: "A body is at rest...",
          options: [{ id: "A", text: "Option A" }],
          answerKey: { correctOptionIds: ["A"] },
          explanation: "This must remain private."
        }])
      },
      question: { findMany: jest.fn().mockResolvedValue([{ id: "question-1", type: "MCQ_SINGLE" }]) }
    };
    (prisma as any).withUserContext = async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma);
    const service = new AttemptsService(prisma as any);

    const result = await service.getAttempt("attempt-1", "student-1");

    expect(prisma.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", userId: "student-1" }
    }));
    expect(result.test.sections[0].questions[0]).toEqual(expect.objectContaining({
      stem: "A body is at rest...",
      options: [{ id: "A", text: "Option A" }]
    }));
    expect(result.test.sections[0].questions[0]).not.toHaveProperty("answerKey");
    expect(result.test.sections[0].questions[0]).not.toHaveProperty("explanation");
    expect(JSON.stringify(result)).not.toContain("This must remain private.");
  });

  it("does not return an attempt belonging to another student", async () => {
    const prisma = { testAttempt: { findFirst: jest.fn().mockResolvedValue(null) } };
    (prisma as any).withUserContext = async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma);
    const service = new AttemptsService(prisma as any);

    await expect(service.getAttempt("attempt-1", "different-student")).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", userId: "different-student" }
    }));
  });

  it("rejects a client-selected organization that does not match the persisted assignment tenant", async () => {
    const tx = {
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-1",
          assignment: { organizationId: "org-trusted" },
        }),
      },
    };
    const prisma: any = {
      withUserContext: jest.fn(async (_userId: string, work: (db: any) => Promise<unknown>) => work(tx)),
    };
    const service = new AttemptsService(prisma);

    await expect(service.getAttempt("attempt-1", "student-1", "org-spoofed")).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.withUserContext).toHaveBeenCalledTimes(1);
    expect(tx.testAttempt.findFirst).toHaveBeenCalledWith({
      where: { id: "attempt-1", userId: "student-1" },
      select: { id: true, assignment: { select: { organizationId: true } } },
    });
  });

  it("does not disclose an attempt when its persisted organization differs from the requested tenant", async () => {
    const tx = {
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-2",
          assignment: { organizationId: "org-a" },
        }),
      },
    };
    const prisma: any = {
      withUserContext: jest.fn(async (_userId: string, work: (db: any) => Promise<unknown>) => work(tx)),
    };
    const service = new AttemptsService(prisma);

    await expect(service.getAttempt("attempt-2", "student-1", "org-b")).rejects.toMatchObject({
      status: 404,
      message: "Attempt not found",
    });
    expect(prisma.withUserContext).toHaveBeenCalledTimes(1);
  });
});
