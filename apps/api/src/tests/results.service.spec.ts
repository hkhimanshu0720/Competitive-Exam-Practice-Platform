import { NotFoundException } from "@nestjs/common";
import { AttemptStatus } from "@prisma/client";
import { ResultsService } from "./results.service";

describe("ResultsService", () => {
  it("returns a result only for the owning student after evaluation", async () => {
    const submittedAt = new Date("2026-12-03T10:30:00.000Z");
    const prisma = {
      testAttempt: {
        findFirst: jest.fn().mockResolvedValueOnce({ id: "attempt-1", assignment: null }).mockResolvedValueOnce({
          id: "attempt-1",
          userId: "student-1",
          status: AttemptStatus.EVALUATED,
          startedAt: new Date("2026-12-03T10:00:00.000Z"),
          submittedAt,
          score: 4,
          testVersion: {
            test: { title: "Physics Mock" },
            totalMarks: 4,
            sections: [{
              id: "section-1",
              title: "Mechanics",
              questions: [{ id: "test-question-1", position: 1, marks: 4, negativeMarks: 1 }]
            }]
          },
          answers: [{
            testQuestionId: "test-question-1",
            response: { correctOptionIds: ["A"] },
            isCorrect: true,
            awardedMarks: 4,
            answerKey: { correctOptionIds: ["A"] },
            explanation: "Private explanation"
          }]
        })
      }
    };
    const service = new ResultsService(prisma as any);

    const result = await service.result("attempt-1", "student-1");

    expect(prisma.testAttempt.findFirst).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { id: "attempt-1", userId: "student-1", status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] } },
      select: { id: true, assignment: { select: { organizationId: true } } }
    }));
    expect(prisma.testAttempt.findFirst).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: { id: "attempt-1", userId: "student-1", status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] } }
    }));
    expect(result.percentage).toBe(100);
    expect(result.correct).toBe(1);
    expect(result.sections[0].questions[0]).not.toHaveProperty("answerKey");
    expect(result.sections[0].questions[0]).not.toHaveProperty("explanation");
    expect(JSON.stringify(result)).not.toContain("Private explanation");
  });

  it("does not release results for an in-progress or non-owned attempt", async () => {
    const prisma = { testAttempt: { findFirst: jest.fn().mockResolvedValue(null) } };
    const service = new ResultsService(prisma as any);

    await expect(service.result("attempt-1", "different-student")).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: "attempt-1",
        userId: "different-student",
        status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] }
      })
    }));
  });
});
