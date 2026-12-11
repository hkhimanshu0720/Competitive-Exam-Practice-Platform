import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Runs organization-scoped database work in one interactive transaction.
   * The transaction-local setting is automatically cleared by PostgreSQL when
   * the transaction ends, preventing tenant context leaking through the pool.
   *
   * Callers must use the transaction client passed to the callback for every
   * query that should be protected by organization RLS policies.
   */
  /**
   * Runs authenticated-user bootstrap or tenant work with transaction-local
   * identity settings. userId must come from the verified server principal.
   */
  withUserContext<T>(
    userId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    organizationId?: string,
    options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    if (!userId || userId.trim() !== userId) {
      throw new Error("A valid user ID is required");
    }
    if (organizationId !== undefined && (!organizationId || organizationId.trim() !== organizationId)) {
      throw new Error("A valid organization ID is required");
    }

    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${organizationId ?? ""}, true)`;
      return work(tx);
    }, options);
  }


  /**
   * Runs refresh-session bootstrap work with a transaction-local hash of the
   * presented refresh token. The hash is derived by the server; callers must
   * never pass a raw token or client-controlled identity/context here.
   */
  withRefreshTokenContext<T>(
    tokenHash: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    nextTokenHash?: string,
  ): Promise<T> {
    if (!tokenHash || !/^[a-f0-9]{64}$/.test(tokenHash)) {
      throw new Error("A valid refresh token hash is required");
    }
    if (nextTokenHash !== undefined && !/^[a-f0-9]{64}$/.test(nextTokenHash)) {
      throw new Error("A valid next refresh token hash is required");
    }

    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_refresh_token_hash', ${tokenHash}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_next_refresh_token_hash', ${nextTokenHash ?? ""}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_user_id', '', true)`;
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
      return work(tx);
    });
  }

  withInvitationTokenContext<T>(
    userId: string,
    tokenHash: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!userId || userId.trim() !== userId || !tokenHash || !/^[a-f0-9]{64}$/.test(tokenHash)) {
      throw new Error("A valid user ID and invitation token hash are required");
    }

    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', '', true)`;
      await tx.$executeRaw`SELECT set_config('app.current_invitation_token_hash', ${tokenHash}, true)`;
      return work(tx);
    });
  }

  withOrganizationContext<T>(
    organizationId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    if (!organizationId || organizationId.trim() !== organizationId) {
      throw new Error("A valid organization ID is required");
    }

    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${organizationId}, true)`;
      return work(tx);
    }, options);
  }
}
