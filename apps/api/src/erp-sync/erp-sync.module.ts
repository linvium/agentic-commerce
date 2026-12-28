import {
  erpSyncBindingCreate,
  erpSyncBindingDelete,
  erpSyncBindingList,
  erpSyncInfo,
  erpSyncPullOrders,
  erpSyncPush,
  erpSyncRunGet,
  erpSyncRunList,
} from '@commerce/contracts';
import { Inject, Module, type DynamicModule, type OnModuleInit } from '@nestjs/common';
import { OperationHandlers } from '../gateway/handlers.js';
import { bindingHandlers } from './binding.handlers.js';
import { erpSyncHandlers } from './erp-sync.handlers.js';
import {
  resolveErpSyncDependencies,
  type ErpSyncDependencies,
  type ErpSyncModuleOptions,
} from './ports.js';

const ERP_SYNC_DEPENDENCIES = Symbol('ERP_SYNC_DEPENDENCIES');

/** F24 addendum: an ERP that cannot be reached calls us (slices F24.19–F24.24). */
@Module({})
export class ErpSyncModule implements OnModuleInit {
  constructor(
    @Inject(OperationHandlers) private readonly handlers: OperationHandlers,
    @Inject(ERP_SYNC_DEPENDENCIES) private readonly deps: ErpSyncDependencies,
  ) {}

  static forRoot(options: ErpSyncModuleOptions = {}): DynamicModule {
    return {
      module: ErpSyncModule,
      providers: [
        { provide: ERP_SYNC_DEPENDENCIES, useValue: resolveErpSyncDependencies(options) },
      ],
    };
  }

  onModuleInit(): void {
    const runtime = { ...this.deps, handlers: this.handlers };
    const sync = erpSyncHandlers(runtime);
    const staff = bindingHandlers(runtime);
    this.handlers.implement(erpSyncPush, sync.push);
    this.handlers.implement(erpSyncPullOrders, sync.pullOrders);
    this.handlers.implement(erpSyncInfo, sync.info);
    this.handlers.implement(erpSyncBindingList, staff.bindingList);
    this.handlers.implement(erpSyncBindingCreate, staff.bindingCreate);
    this.handlers.implement(erpSyncBindingDelete, staff.bindingDelete);
    this.handlers.implement(erpSyncRunList, staff.runList);
    this.handlers.implement(erpSyncRunGet, staff.runGet);
  }
}
