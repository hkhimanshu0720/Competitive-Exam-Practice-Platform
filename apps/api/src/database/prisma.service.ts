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
