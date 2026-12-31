import {
  environmentCreate,
  environmentGet,
  environmentList,
  environmentSetMaintenance,
  environmentOperationGet,
  environmentOperationList,
  storeCreate,
  storeGet,
  storeList,
  storeUpdate,
} from '@commerce/contracts';
import type { PlatformMailer } from '@commerce/auth';
import { startJobProcessor, type RunningJobs } from '@commerce/events';
import {
  Inject,
  Logger,
  Module,
  type DynamicModule,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AccessResolver } from '../access/resolver.js';
import { AUDIT_WRITER, type AuditWriter } from '../audit/ports.js';
import { DatabaseAuditWriter } from '../audit/writer.js';
import { DEFAULT_DASHBOARD_BASE_URL } from '../members/ports.js';
import { OperationHandlers } from '../gateway/handlers.js';
import { ProvisioningEngine } from './engine.js';
import { environmentHandlers } from './handlers.js';
import { MAINTENANCE_JOB, maintenanceSweeper } from './maintenance.js';
import { PLAN_LIMITS, UnlimitedPlan, type PlanLimits } from './ports.js';
import { defaultProviders, type ProviderRegistry } from './providers.js';

export type EnvironmentsModuleOptions = {
  /** Where API hostnames live: `{slug}.{region}.api.{platformDomain}`. */
  platformDomain: string;
  access: AccessResolver;
  audit?: AuditWriter;
  limits?: PlanLimits;
  providers?: ProviderRegistry;
  brandNames?: readonly string[];
  /** Poll for due operations this often (ms) from this process; unset in tests, which call `runDue()`. */
  pollMs?: number;
  /** Retry delays of a failing step; tests shorten them. */
  backoffMs?: readonly number[];
  /** Processes the worker's `environments.maintenance` ticks; unset in tests, which call the sweeper. */
  jobsConnection?: Redis;
  /** Sends the email before maintenance ends by itself. */
  mailer?: PlatformMailer;
  dashboardBaseUrl?: string;
};

const OPTIONS = Symbol('ENVIRONMENTS_OPTIONS');

/**
 * Binds the `store.*`, `environment.*` and `environment_operation.*` operations, runs the
 * provisioning engine (F02.13) and ends forgotten maintenance (F02.14).
 */
@Module({})
export class EnvironmentsModule
  implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown
{
  readonly #log = new Logger(EnvironmentsModule.name);
  #sweeper: RunningJobs | undefined;

  constructor(
    @Inject(OperationHandlers) private readonly handlers: OperationHandlers,
    @Inject(AUDIT_WRITER) private readonly audit: AuditWriter,
    @Inject(PLAN_LIMITS) private readonly limits: PlanLimits,
    @Inject(OPTIONS) private readonly options: EnvironmentsModuleOptions,
    @Inject(ProvisioningEngine) private readonly engine: ProvisioningEngine,
  ) {}

  static forRoot(options: EnvironmentsModuleOptions): DynamicModule {
    const audit = options.audit ?? new DatabaseAuditWriter();
    return {
      module: EnvironmentsModule,
      providers: [
        { provide: OPTIONS, useValue: options },
        { provide: AUDIT_WRITER, useValue: audit },
        { provide: PLAN_LIMITS, useValue: options.limits ?? new UnlimitedPlan() },
        {
          provide: ProvisioningEngine,
          useValue: new ProvisioningEngine({
            providers: options.providers ?? defaultProviders(),
            audit,
            ...(options.backoffMs ? { backoffMs: options.backoffMs } : {}),
            onError: (error) => {
              console.error('environment provisioning', error);
            },
          }),
        },
      ],
      exports: [ProvisioningEngine],
    };
  }

  onModuleInit(): void {
    const h = environmentHandlers({
      audit: this.audit,
      limits: this.limits,
      access: this.options.access,
      platformDomain: this.options.platformDomain,
      ...(this.options.brandNames ? { brandNames: this.options.brandNames } : {}),
    });
    this.handlers.implement(storeList, h.storeList);
    this.handlers.implement(storeGet, h.storeGet);
    this.handlers.implement(storeCreate, h.storeCreate);
    this.handlers.implement(storeUpdate, h.storeUpdate);
    this.handlers.implement(environmentList, h.environmentList);
    this.handlers.implement(environmentGet, h.environmentGet);
    this.handlers.implement(environmentCreate, h.environmentCreate);
    this.handlers.implement(environmentSetMaintenance, h.environmentSetMaintenance);
    this.handlers.implement(environmentOperationList, h.operationList);
    this.handlers.implement(environmentOperationGet, h.operationGet);
    if (this.options.pollMs) this.engine.start(this.options.pollMs);
  }

  onApplicationBootstrap(): void {
    const { jobsConnection: connection, mailer, dashboardBaseUrl } = this.options;
    if (!connection) return;
    const sweeper = maintenanceSweeper({
      audit: this.audit,
      mailer,
      dashboardBaseUrl: dashboardBaseUrl ?? DEFAULT_DASHBOARD_BASE_URL,
    });
    this.#sweeper = startJobProcessor(MAINTENANCE_JOB, () => sweeper.tick(), {
      connection,
      onError: (error) => {
        this.#log.error(error instanceof Error ? error.stack : String(error));
      },
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.#sweeper?.stop();
    this.engine.stop();
  }
}
