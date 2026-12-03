import { AttemptStatus } from "@prisma/client";
import { AttemptsService } from "./attempts.service";

describe("AttemptsService expiration handling", () => {
  it("finalizes an expired in-progress attempt before returning its state", async () => {
    const expiredAt = new Date(Date.now() - 1_000);
    const activeAttempt = {
      id: "attempt-expired",
      status: AttemptStatus.IN_PROGRESS,
      expiresAt: expiredAt,
      testVersion: {
        test: { title: "Timed Mock" },
        durationSecs: 60,
        sections: []
      },
      answers: []
    };
    const evaluatedAttempt = {
      ...activeAttempt,
      status: AttemptStatus.EXPIRED,
      submittedAt: new Date(),
      evaluatedAt: new Date()
    };
    const prisma = {
      testAttempt: { findFirst: jest.fn()
        .mockResolvedValueOnce({ id: "attempt-expired", assignment: null })
        .mockResolvedValueOnce(activeAttempt)
        .mockResolvedValueOnce({ id: "attempt-expired", assignment: null })
        .mockResolvedValueOnce(evaluatedAttempt) },
      questionVersion: { findMany: jest.fn().mockResolvedValue([]) },
      question: { findMany: jest.fn().mockResolvedValue([]) }
    };
    (prisma as any).withUserContext = async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma);
    const service = new AttemptsService(prisma as any);
    const finalize = jest.spyOn(service as any, "finalize").mockResolvedValue({
      id: "attempt-expired",
      status: AttemptStatus.EXPIRED,
      score: 0
    });

    const result = await service.getAttempt("attempt-expired", "student-1");

    expect(finalize).toHaveBeenCalledWith("attempt-expired", "student-1", true, undefined);
    expect(prisma.testAttempt.findFirst).toHaveBeenCalledTimes(4);
    expect(result.status).toBe(AttemptStatus.EXPIRED);
  });
});
