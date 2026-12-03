import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { QuestionStatus, QuestionType, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { CreateQuestionDto } from "./dto/create-question.dto";

@Injectable()
export class QuestionsService {
  constructor(private readonly prisma: PrismaService) {}

  async createOrganizationQuestion(userId: string, organizationId: string, dto: CreateQuestionDto) {
    this.validateQuestionShape(dto.type, dto.options, dto.answerKey);
    return this.prisma.withOrganizationContext(organizationId, tx => tx.question.create({
      data: {
        ownerType: "ORGANIZATION", organizationId, createdById: userId, type: dto.type,
        versions: { create: { version: 1, stem: dto.stem as Prisma.InputJsonValue, options: dto.options as Prisma.InputJsonValue | undefined, answerKey: dto.answerKey as Prisma.InputJsonValue | undefined, explanation: dto.explanation as Prisma.InputJsonValue | undefined, marks: dto.marks ?? 1, negativeMarks: dto.negativeMarks ?? 0 } },
      },
      select: { id: true, ownerType: true, organizationId: true, type: true, status: true, currentVersion: true, createdAt: true },
    }));
  }

  listOrganizationQuestions(organizationId: string) {
    return this.prisma.withOrganizationContext(organizationId, tx => tx.question.findMany({
      where: { organizationId, ownerType: "ORGANIZATION", status: { not: "ARCHIVED" } },
      orderBy: { updatedAt: "desc" },
      select: { id: true, type: true, status: true, currentVersion: true, createdAt: true, updatedAt: true, versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, version: true, stem: true, options: true, marks: true, negativeMarks: true } } },
    }));
  }

  async submitForReview(questionId: string, organizationId: string, userId: string) {
    return this.prisma.withOrganizationContext(organizationId, async tx => {
      const question = await tx.question.findFirst({ where: { id: questionId, organizationId, ownerType: "ORGANIZATION" }, select: { id: true, createdById: true, status: true } });
      if (!question) throw new NotFoundException("Question not found");
      if (question.createdById !== userId) throw new ForbiddenException("Only the question creator can submit it for review");
      if (question.status !== QuestionStatus.DRAFT) throw new ForbiddenException("Only draft questions can be submitted");
      return tx.question.update({ where: { id: question.id }, data: { status: QuestionStatus.IN_REVIEW }, select: { id: true, status: true, updatedAt: true } });
    });
  }

  async review(questionId: string, organizationId: string, approve: boolean) {
    return this.prisma.withOrganizationContext(organizationId, async tx => {
      const question = await tx.question.findFirst({ where: { id: questionId, organizationId, ownerType: "ORGANIZATION", status: QuestionStatus.IN_REVIEW }, select: { id: true } });
      if (!question) throw new NotFoundException("Question awaiting review was not found");
      return tx.question.update({ where: { id: question.id }, data: { status: approve ? QuestionStatus.APPROVED : QuestionStatus.DRAFT }, select: { id: true, status: true, updatedAt: true } });
    });
  }

  private validateQuestionShape(type: QuestionType, options?: Record<string, unknown>, answerKey?: Record<string, unknown>) {
    if ((type === QuestionType.MCQ_SINGLE || type === QuestionType.MCQ_MULTIPLE) && (!options || !answerKey)) throw new ForbiddenException("MCQ questions require options and an answer key");
    if ((type === QuestionType.INTEGER || type === QuestionType.NUMERICAL) && !answerKey) throw new ForbiddenException("Numerical questions require an answer key");
  }
}
