import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../database/prisma.service";

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

@Injectable()
export class InvitationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, invitedById: string, emailInput: string, role: "STUDENT" | "FACULTY") {
    const email = emailInput.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return this.prisma.withOrganizationContext(organizationId, async tx => {
      if (existingUser) {
        const membership = await tx.membership.findUnique({ where: { userId_organizationId: { userId: existingUser.id, organizationId } } });
        if (membership) throw new ConflictException("This user is already a member of the organization");
      }
      const pending = await tx.invitation.findFirst({ where: { organizationId, email, status: "PENDING", expiresAt: { gt: new Date() } } });
      if (pending) throw new ConflictException("A pending invitation already exists for this email");
      await tx.invitation.create({ data: { organizationId, invitedById, email, role, tokenHash: digest(token), expiresAt } });
      // Development-only token delivery. Replace with an email provider before production.
      return { email, role, expiresAt, invitationToken: token };
    });
  }

  async accept(userId: string, token: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, status: true } });
    if (!user || user.status !== "ACTIVE") throw new ForbiddenException("An active account is required");
    const tokenHash = digest(token);

    return this.prisma.withInvitationTokenContext(userId, tokenHash, async tx => {
      const invitation = await tx.invitation.findUnique({ where: { tokenHash }, include: { organization: true } });
      if (!invitation || invitation.status !== "PENDING" || invitation.expiresAt <= new Date() || invitation.organization.status !== "ACTIVE") {
        throw new NotFoundException("Invitation is invalid, expired, or no longer available");
      }
      if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
        throw new ForbiddenException("Sign in with the email address that received this invitation");
      }

      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${invitation.organizationId}, true)`;
      const membership = await tx.membership.findUnique({
        where: { userId_organizationId: { userId, organizationId: invitation.organizationId } },
      });
      if (membership) throw new ConflictException("You are already a member of this organization");

      const claimed = await tx.invitation.updateMany({
        where: { id: invitation.id, status: "PENDING", expiresAt: { gt: new Date() } },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw new ConflictException("Invitation has already been used");
      await tx.membership.create({ data: { userId, organizationId: invitation.organizationId, role: invitation.role } });
      return { organizationId: invitation.organizationId, organizationName: invitation.organization.name, role: invitation.role };
    });
  }
}
