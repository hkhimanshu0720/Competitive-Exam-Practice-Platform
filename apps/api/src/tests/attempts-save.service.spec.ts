import { ConflictException } from "@nestjs/common";
import { AttemptStatus } from "@prisma/client";
import { AttemptsService } from "./attempts.service";

describe("AttemptsService.save", () => {
  const makeService = (response: unknown) => {
    const tx = {
      $queryRaw: jest.fn(),
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-1",
          status: AttemptStatus.IN_PROGRESS,
          expiresAt: new Date(Date.now() + 60_000),
          testVersionId: "test-version-1"
        })
      },
      testQuestion: { findFirst: jest.fn().mockResolvedValue({ id: "question-1" }) },
      attemptAnswer: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({
          id: "answer-1",
          testQuestionId: "question-1",
          savedAt: new Date()
        })
      }
    };
    const prisma: any = {
      testAttempt: { findFirst: jest.fn().mockResolvedValue({ id: "attempt-1", assignment: null }) },
      withUserContext: jest.fn(async (_userId: string, work: (client: typeof tx) => unknown) => work(tx)),
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) => callback(tx))
    };
    return { service: new AttemptsService(prisma as any), tx, prisma };
  };

  it("deletes the stored answer when the student clears a response", async () => {
    const { service, tx } = makeService(null);

    const result = await service.save("attempt-1", "student-1", {
      testQuestionId: "question-1",
      response: null
    });

    expect(tx.attemptAnswer.deleteMany).toHaveBeenCalledWith({
      where: { attemptId: "attempt-1", testQuestionId: "question-1" }
    });
    expect(tx.attemptAnswer.upsert).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({ cleared: true, id: null }));
  });

  it("deletes an empty multi-select response", async () => {
    const { service, tx } = makeService({ correctOptionIds: [] });

    await service.save("attempt-1", "student-1", {
      testQuestionId: "question-1",
      response: { correctOptionIds: [] }
    });

    expect(tx.attemptAnswer.deleteMany).toHaveBeenCalledTimes(1);
    expect(tx.attemptAnswer.upsert).not.toHaveBeenCalled();
  });

  it("rejects writes after the attempt is closed", async () => {
    const { service, tx } = makeService({ value: "42" });
    tx.testAttempt.findFirst.mockResolvedValue({
      id: "attempt-1",
      status: AttemptStatus.EVALUATED,
      expiresAt: new Date(Date.now() + 60_000),
      testVersionId: "test-version-1"
    });

    await expect(service.save("attempt-1", "student-1", {
      testQuestionId: "question-1",
      response: { value: "42" }
    })).rejects.toBeInstanceOf(ConflictException);

    expect(tx.attemptAnswer.upsert).not.toHaveBeenCalled();
    expect(tx.attemptAnswer.deleteMany).not.toHaveBeenCalled();
  });

  it("persists a non-empty numerical response", async () => {
    const { service, tx } = makeService({ value: "42" });

    await service.save("attempt-1", "student-1", {
      testQuestionId: "question-1",
      response: { value: "42" }
    });

    expect(tx.attemptAnswer.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { attemptId_testQuestionId: { attemptId: "attempt-1", testQuestionId: "question-1" } },
      create: expect.objectContaining({ attemptId: "attempt-1", testQuestionId: "question-1" }),
      update: expect.objectContaining({ response: { value: "42" } })
    }));
  });
  it("rejects an attempt when the request organization differs from its persisted assignment", async () => {
    const tx = {
      $queryRaw: jest.fn(),
      testAttempt: { findFirst: jest.fn() },
      testQuestion: { findFirst: jest.fn() },
      attemptAnswer: { deleteMany: jest.fn(), upsert: jest.fn() }
    };
    const prisma: any = {
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-1",
          assignment: { organizationId: "org-owner" }
        })
      },
      withUserContext: jest.fn(async (_userId: string, work: (client: typeof tx) => unknown) => work({ testAttempt: prisma.testAttempt } as any)),
      $transaction: jest.fn()
    };
    const service = new AttemptsService(prisma as any);

    await expect(service.save("attempt-1", "student-1", {
      testQuestionId: "question-1",
      response: { value: "42" }
    }, "org-attacker")).rejects.toBeInstanceOf((await import("@nestjs/common")).NotFoundException);

    expect(prisma.withUserContext).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.testAttempt.findFirst).not.toHaveBeenCalled();
  });

});
