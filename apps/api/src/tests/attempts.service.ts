import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { AttemptStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { SaveAnswerDto } from "./dto/save-answer.dto";

@Injectable()
export class AttemptsService {
  constructor(private readonly prisma: PrismaService) {}

  private async withAttemptContext<T>(
    attemptId: string,
    userId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
    trustedOrganizationId?: string,
  ): Promise<T> {
    // Resolve tenant ownership from the persisted attempt relationship on every
    // request. The organization header is a selector, never proof of ownership.
    const scope = await this.prisma.withUserContext(userId, tx => tx.testAttempt.findFirst({
      where: { id: attemptId, userId },
      select: { id: true, assignment: { select: { organizationId: true } } },
    }));
    if (!scope) throw new NotFoundException("Attempt not found");
    const organizationId = scope.assignment?.organizationId ?? undefined;
    if (trustedOrganizationId && organizationId !== trustedOrganizationId) {
      throw new NotFoundException("Attempt not found");
    }
    if (organizationId) return this.prisma.withUserContext(userId, work, organizationId, options);
    return this.prisma.withUserContext(userId, work, undefined, options);
  }

  async start(testId: string, organizationId: string, userId: string) {
    const now = new Date();
    const assignment = await this.prisma.withUserContext(userId, tx =>
      tx.testAssignment.findFirst({
        where: { organizationId, recipients: { some: { userId } }, testVersion: { test: { id: testId } },
          AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
        select: { id: true },
      }),
      organizationId,
    );
    if (!assignment) throw new NotFoundException("Active test assignment not found");
    return this.startAssigned(assignment.id, organizationId, userId);
  }

  async startAssigned(assignmentId: string, organizationId: string, userId: string) {
    const now = new Date();
    let attemptId: string;
    try {
      const created = await this.prisma.withUserContext(userId, async tx => {
        // Lock the tenant-owned assignment row before checking the attempt limit.
        await tx.$queryRaw`SELECT "id" FROM "TestAssignment" WHERE "id" = ${assignmentId} AND "organizationId" = ${organizationId} FOR UPDATE`;
        const assignment = await tx.testAssignment.findFirst({
          where: { id: assignmentId, organizationId, recipients: { some: { userId } },
            AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
          select: { id: true, maxAttempts: true, testVersionId: true, testVersion: { select: { durationSecs: true } } },
        });
        if (!assignment) throw new NotFoundException("Active test assignment not found");
        const attempts = await tx.testAttempt.count({ where: { assignmentId, userId } });
        if (attempts >= assignment.maxAttempts) throw new ConflictException("Maximum attempts reached for this assignment");
        return tx.testAttempt.create({
          data: { assignmentId, testVersionId: assignment.testVersionId, userId, expiresAt: new Date(now.getTime() + assignment.testVersion.durationSecs * 1000) },
          select: { id: true },
        });
      }, organizationId);
      attemptId = created.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        throw new ConflictException("Another attempt was started at the same time. Refresh and try again.");
      }
      throw error;
    }
    return this.getAttempt(attemptId, userId, organizationId);
  }

  async getAttempt(attemptId: string, userId: string, organizationId?: string): Promise<any> {
    const scope = await this.prisma.withUserContext(userId, tx => tx.testAttempt.findFirst({
      where: { id: attemptId, userId },
      select: { id: true, assignment: { select: { organizationId: true } } },
    }));
    if (!scope) throw new NotFoundException("Attempt not found");
    const resolvedOrganizationId = scope.assignment?.organizationId ?? undefined;
    if (organizationId && organizationId !== resolvedOrganizationId) {
      throw new NotFoundException("Attempt not found");
    }
    if (!resolvedOrganizationId) {
      // Standalone practice attempts have no organization tenant.
      return this.prisma.withUserContext(userId, tx => this.getAttemptData(tx, attemptId, userId, resolvedOrganizationId));
    }
    return this.prisma.withUserContext(userId, tx =>
      this.getAttemptData(tx, attemptId, userId, resolvedOrganizationId),
      resolvedOrganizationId,
    );
  }

  private async getAttemptData(db: any, attemptId: string, userId: string, organizationId?: string): Promise<any> {
    const attempt = await db.testAttempt.findFirst({
      where: { id: attemptId, userId },
      include: { testVersion: { include: { test: true, sections: { orderBy: { position: "asc" }, include: { questions: { orderBy: { position: "asc" } } } } } }, answers: true },
    });
    if (!attempt) throw new NotFoundException("Attempt not found");
    if (attempt.status === AttemptStatus.IN_PROGRESS && attempt.expiresAt <= new Date()) {
      await this.finalize(attempt.id, userId, true, organizationId);
      return this.getAttempt(attemptId, userId, organizationId);
    }
    const questionVersionIds = attempt.testVersion.sections.flatMap((section: any) => section.questions.map((q: any) => q.questionVersionId));
    const [versions, questionTypes] = await Promise.all([
      db.questionVersion.findMany({ where: { id: { in: questionVersionIds } }, select: { id: true, stem: true, options: true } }),
      db.question.findMany({ where: { id: { in: attempt.testVersion.sections.flatMap((section: any) => section.questions.map((q: any) => q.questionId)) } }, select: { id: true, type: true } }),
    ]);
    const typeMap = new Map<string, string>(questionTypes.map((q: any) => [q.id, q.type]));
    const versionMap = new Map<string, { stem: Prisma.JsonValue; options: Prisma.JsonValue }>(versions.map((v: any) => [v.id, { stem: v.stem, options: v.options }]));
    const answerMap = new Map(attempt.answers.map((answer: any) => [answer.testQuestionId, answer.response]));
    return {
      id: attempt.id, status: attempt.status, startedAt: attempt.startedAt, expiresAt: attempt.expiresAt, submittedAt: attempt.submittedAt, evaluatedAt: attempt.evaluatedAt, score: attempt.score, serverTime: new Date(),
      test: { title: attempt.testVersion.test.title, durationSecs: attempt.testVersion.durationSecs,
        sections: attempt.testVersion.sections.map((section: any) => ({ id: section.id, title: section.title, questions: section.questions.map((q: any) => {
          const content = versionMap.get(q.questionVersionId);
          return { id: q.id, questionType: typeMap.get(q.questionId) ?? "MCQ_SINGLE", position: q.position, marks: q.marks, negativeMarks: q.negativeMarks, stem: content?.stem ?? null, options: content?.options ?? null };
        }) })) },
      answers: Object.fromEntries(answerMap),
    };
  }

  async save(attemptId: string, userId: string, dto: SaveAnswerDto, organizationId?: string) {
    return this.withAttemptContext(attemptId, userId, async tx => {
      // Serialize answer writes with finalization so no answer can be saved
      // after the attempt has been evaluated.
      await tx.$queryRaw`SELECT "id" FROM "TestAttempt" WHERE "id" = ${attemptId} AND "userId" = ${userId} FOR UPDATE`;
      const attempt = await tx.testAttempt.findFirst({ where: { id: attemptId, userId }, select: { id: true, status: true, expiresAt: true, testVersionId: true } });
      if (!attempt) throw new NotFoundException("Attempt not found");
      if (attempt.status !== AttemptStatus.IN_PROGRESS) throw new ConflictException("This attempt is already closed");
      if (attempt.expiresAt <= new Date()) throw new ConflictException("The test time has expired");
      const question = await tx.testQuestion.findFirst({ where: { id: dto.testQuestionId, section: { testVersionId: attempt.testVersionId } }, select: { id: true } });
      if (!question) throw new BadRequestException("Question does not belong to this attempt");
      const response = dto.response as Prisma.InputJsonValue | undefined;
      const responseObject = response && typeof response === "object" && !Array.isArray(response)
        ? response as Record<string, unknown>
        : null;
      const isCleared = response == null
        || (responseObject !== null && (
          ("value" in responseObject && (responseObject.value === null || responseObject.value === ""))
          || ("correctOptionIds" in responseObject && Array.isArray(responseObject.correctOptionIds) && responseObject.correctOptionIds.length === 0)
        ));
      if (isCleared) {
        await tx.attemptAnswer.deleteMany({ where: { attemptId, testQuestionId: dto.testQuestionId } });
        return { id: null, testQuestionId: dto.testQuestionId, savedAt: new Date(), cleared: true };
      }
      return tx.attemptAnswer.upsert({
        where: { attemptId_testQuestionId: { attemptId, testQuestionId: dto.testQuestionId } },
        create: { attemptId, testQuestionId: dto.testQuestionId, response: response as Prisma.InputJsonValue },
        update: { response: response as Prisma.InputJsonValue, savedAt: new Date() },
        select: { id: true, testQuestionId: true, savedAt: true },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }, organizationId);
  }

  async submit(attemptId: string, userId: string, organizationId?: string) { return this.finalize(attemptId, userId, false, organizationId); }

  private async finalize(attemptId: string, userId: string, expired: boolean, organizationId?: string) {
    return this.withAttemptContext(attemptId, userId, async tx => {
      // Lock the attempt row to coordinate submission with in-flight answer saves.
      await tx.$queryRaw`SELECT "id" FROM "TestAttempt" WHERE "id" = ${attemptId} AND "userId" = ${userId} FOR UPDATE`;
      const attempt = await tx.testAttempt.findFirst({ where: { id: attemptId, userId }, include: { testVersion: { include: { sections: { include: { questions: true } } } }, answers: true } });
      if (!attempt) throw new NotFoundException("Attempt not found");
      if (attempt.status !== AttemptStatus.IN_PROGRESS) return { id: attempt.id, status: attempt.status, score: attempt.score };
      if (attempt.expiresAt <= new Date()) expired = true;
      const answers = new Map(attempt.answers.map(a => [a.testQuestionId, a]));
      const questionVersionIds = [...new Set(attempt.testVersion.sections.flatMap(section => section.questions.map(q => q.questionVersionId)))];
      const versions = await tx.questionVersion.findMany({ where: { id: { in: questionVersionIds } }, select: { id: true, answerKey: true } });
      const answerKeys = new Map(versions.map(v => [v.id, v.answerKey]));
      let score = new Prisma.Decimal(0);
      for (const section of attempt.testVersion.sections) for (const item of section.questions) {
        const answer = answers.get(item.id);
        const correct = !!answer && this.equalResponse(answer.response, answerKeys.get(item.questionVersionId) ?? null);
        const awarded = correct ? item.marks : answer ? item.negativeMarks.negated() : new Prisma.Decimal(0);
        score = score.add(awarded);
        if (answer) await tx.attemptAnswer.update({ where: { id: answer.id }, data: { isCorrect: correct, awardedMarks: awarded } });
      }
      const status = expired ? AttemptStatus.EXPIRED : AttemptStatus.EVALUATED;
      const result = await tx.testAttempt.updateMany({ where: { id: attempt.id, status: AttemptStatus.IN_PROGRESS }, data: { status, submittedAt: new Date(), evaluatedAt: new Date(), score } });
      if (result.count !== 1) throw new ConflictException("Attempt was submitted concurrently");
      return { id: attempt.id, status, score };
    }, undefined, organizationId);
  }

  private equalResponse(response: Prisma.JsonValue | null, answerKey: Prisma.JsonValue | null): boolean {
    if (response === null || answerKey === null) return false;
    const canonical = (value: unknown): string => {
      if (Array.isArray(value)) return "[" + value.map(canonical).sort().join(",") + "]";
      if (value && typeof value === "object") return "{" + Object.keys(value as object).sort().map(k => JSON.stringify(k) + ":" + canonical((value as Record<string, unknown>)[k])).join(",") + "}";
      return JSON.stringify(value);
    };
    return canonical(response) === canonical(answerKey);
  }
}
