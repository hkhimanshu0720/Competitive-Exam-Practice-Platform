import { Injectable } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, name: string) {
    const normalized = name.trim().replace(/\s+/g, " ");
    const base = normalized.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "organization";
    const slug = base + "-" + randomBytes(4).toString("hex");
    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({ data: { name: normalized, slug } });
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${organization.id}, true)`;
      await tx.membership.create({ data: { userId, organizationId: organization.id, role: "INSTITUTE_ADMIN" } });
      return { ...organization, role: "INSTITUTE_ADMIN" as const };
    });
  }

  listForUser(userId: string) {
    return this.prisma.withUserContext(userId, tx => tx.membership.findMany({
      where: { userId, organization: { status: "ACTIVE" } },
      select: { role: true, createdAt: true, organization: { select: { id: true, name: true, slug: true, status: true } } },
      orderBy: { createdAt: "asc" },
    }));
  }
 
  async listMembers(organizationId: string, page = 1, pageSize = 20) {
    const safePage = Math.max(1, Math.floor(page) || 1);
    const safeSize = Math.min(100, Math.max(1, Math.floor(pageSize) || 20));
    const where = { organizationId, user: { status: "ACTIVE" as const } };
    return this.prisma.withOrganizationContext(organizationId, async tx => {
      const [items, total] = await Promise.all([
      tx.membership.findMany({
        where, orderBy: [{ role: "asc" }, { createdAt: "desc" }],
        skip: (safePage - 1) * safeSize, take: safeSize,
        select: { id: true, role: true, createdAt: true, user: { select: { id: true, email: true, firstName: true, lastName: true, status: true } } },
      }),
      tx.membership.count({ where }),
      ]);
      return { items, page: safePage, pageSize: safeSize, total, totalPages: Math.ceil(total / safeSize) };
    });
  }
}
