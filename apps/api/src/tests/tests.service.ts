import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, TestStatus } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { CreateTestDto } from "./dto/create-test.dto";
import { CreateTestAssignmentDto } from "./dto/create-test-assignment.dto";

@Injectable()
export class TestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, userId: string, dto: CreateTestDto) {
    this.validatePositions(dto.sections.map(s => s.position), "section");
    for (const section of dto.sections) this.validatePositions(section.questions.map(q => q.position), "question");
    const ids = [...new Set(dto.sections.flatMap(s => s.questions.map(q => q.questionId)))];
    return this.prisma.withOrganizationContext(organizationId, async tx => {
      const questions = await tx.question.findMany({
        where: { id: { in: ids }, status: "APPROVED", OR: [{ ownerType: "PLATFORM" }, { ownerType: "ORGANIZATION", organizationId }] },
        select: { id: true, currentVersion: true, versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, marks: true, negativeMarks: true } } },
      });
      if (questions.length !== ids.length) throw new BadRequestException("Every question must be approved and available to this organization");
      const byId = new Map(questions.map(q => [q.id, q]));
      let total = new Prisma.Decimal(0);
      for (const section of dto.sections) for (const item of section.questions) {
        const qv = byId.get(item.questionId)?.versions[0];
        if (!qv) throw new BadRequestException("Question version is missing");
        total = total.add(item.marks ?? qv.marks);
      }
      return tx.test.create({
        data: {
          organizationId, createdById: userId, title: dto.title.trim(), description: dto.description,
          versions: { create: { version: 1, durationSecs: dto.durationSecs, totalMarks: total,
            sections: { create: dto.sections.map(section => ({
              title: section.title, position: section.position, durationSecs: section.durationSecs,
              questions: { create: section.questions.map(item => {
                const qv = byId.get(item.questionId)!.versions[0]!;
                return { questionId: item.questionId, questionVersionId: qv.id, position: item.position, marks: item.marks ?? qv.marks, negativeMarks: item.negativeMarks ?? qv.negativeMarks };
              }) },
            })) },
          } },
        },
        select: { id: true, title: true, status: true, currentVersion: true, createdAt: true },
      });
    });
  }

  async publish(testId: string, organizationId: string) {
    return this.prisma.withOrganizationContext(organizationId, async tx => {
      const test = await tx.test.findFirst({ where: { id: testId, organizationId, status: TestStatus.DRAFT }, include: { versions: { orderBy: { version: "desc" }, take: 1, include: { sections: { include: { questions: true } } } } } });
      if (!test) throw new NotFoundException("Draft test not found");
      const version = test.versions[0];
      if (!version || !version.sections.length || version.sections.some(section => !section.questions.length)) throw new BadRequestException("A test must contain at least one non-empty section");
      const publishedAt = new Date();
      await tx.$transaction([
        tx.testVersion.update({ where: { id: version.id }, data: { publishedAt } }),
        tx.test.update({ where: { id: test.id }, data: { status: TestStatus.PUBLISHED, currentVersion: version.version } }),
      ]);
      return { id: test.id, status: TestStatus.PUBLISHED, version: version.version, publishedAt };
    });
  }

  listPublishedForStudents(organizationId: string) {
    return this.prisma.withOrganizationContext(organizationId, tx =>
      tx.test.findMany({
        where: { organizationId, status: TestStatus.PUBLISHED },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          title: true,
          description: true,
          versions: {
            where: { publishedAt: { not: null } },
            orderBy: { version: "desc" },
            take: 1,
            select: {
              id: true,
              version: true,
              durationSecs: true,
              totalMarks: true,
              publishedAt: true,
              sections: {
                select: { id: true, title: true, _count: { select: { questions: true } } },
                orderBy: { position: "asc" },
              },
            },
          },
        },
      }),
    );
  }

  list(organizationId: string) {
    return this.prisma.withOrganizationContext(organizationId, tx => tx.test.findMany({ where: { organizationId }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, description: true, status: true, currentVersion: true, createdAt: true, updatedAt: true } }));
  }

  async assign(testId: string, organizationId: string, actorId: string, dto: CreateTestAssignmentDto) {
    return this.prisma.withOrganizationContext(organizationId, async tx => {
      const test = await tx.test.findFirst({
        where: { id: testId, organizationId, status: TestStatus.PUBLISHED },
        include: { versions: { where: { publishedAt: { not: null } }, orderBy: { version: "desc" }, select: { id: true }, take: 1 } },
      });
      if (!test || !test.versions[0]) throw new NotFoundException("Published test not found");
      const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date();
      const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
      if (endsAt && endsAt <= startsAt) throw new BadRequestException("Assignment end must be after its start");
      if (!dto.assignToAllStudents && (!dto.studentIds || dto.studentIds.length === 0)) throw new BadRequestException("Choose students or set assignToAllStudents to true");
      const memberships = await tx.membership.findMany({
        where: { organizationId, role: "STUDENT", ...(dto.assignToAllStudents ? {} : { userId: { in: dto.studentIds } }) },
        select: { userId: true },
      });
      if (!dto.assignToAllStudents && memberships.length !== new Set(dto.studentIds).size) throw new BadRequestException("Every selected user must be a student in this organization");
      if (!memberships.length) throw new BadRequestException("No students are available for this assignment");
      return tx.testAssignment.create({
        data: {
          testVersionId: test.versions[0].id, organizationId, assignedById: actorId,
          startsAt, endsAt, maxAttempts: dto.maxAttempts ?? 1,
          recipients: { create: memberships.map(m => ({ userId: m.userId })) },
        },
        select: { id: true, startsAt: true, endsAt: true, maxAttempts: true, createdAt: true, recipients: { select: { userId: true } } },
      });
    });
  }

  listAssignments(organizationId: string) {
    return this.prisma.withOrganizationContext(organizationId, tx => tx.testAssignment.findMany({
      where: { organizationId }, orderBy: { createdAt: "desc" },
      select: { id: true, startsAt: true, endsAt: true, maxAttempts: true, createdAt: true,
        testVersion: { select: { test: { select: { id: true, title: true } }, version: true } },
        recipients: { select: { userId: true } }, _count: { select: { attempts: true } },
      },
    }));
  }

  listAssignedToStudent(organizationId: string, userId: string) {
    const now = new Date();
    return this.prisma.withOrganizationContext(organizationId, tx => tx.testAssignment.findMany({
      where: { organizationId, recipients: { some: { userId } }, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
      orderBy: { createdAt: "desc" },
      select: { id: true, startsAt: true, endsAt: true, maxAttempts: true, createdAt: true,
        testVersion: { select: { id: true, version: true, durationSecs: true, totalMarks: true, test: { select: { id: true, title: true, description: true } } } },
        _count: { select: { attempts: true } },
      },
    }));
  }

  private validatePositions(positions: number[], label: string) {
    if (new Set(positions).size !== positions.length) throw new BadRequestException(label + " positions must be unique");
  }
}
