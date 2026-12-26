import {
  staffAlertTypeList,
  staffNotificationArchive,
  staffNotificationCountUnread,
  staffNotificationList,
  staffNotificationMarkRead,
  staffNotificationMarkUnread,
  staffNotificationPreferenceList,
  staffNotificationPreferenceReset,
  staffNotificationPreferenceTest,
  staffNotificationPreferenceUpdate,
  staffNotificationUnarchive,
} from '@commerce/contracts';
import { startJobProcessor, type RunningJobs } from '@commerce/events';
import {
  Inject,
  Logger,
  Module,
  Optional,
  type DynamicModule,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { OperationHandlers } from '../gateway/handlers.js';
import { SERVER_MESSAGES } from '../i18n/i18n.module.js';
import type { ServerMessages } from '../i18n/server-messages.js';
import { inboxHandlers } from './inbox.handlers.js';
import { resolveStaffNotifications, type StaffNotificationsDependencies } from './ports.js';
import {
  STAFF_ALERTS_JOB,
  STAFF_ALERTS_SWEEP_JOB,
  staffAlertsSweep,
  staffAlertsTick,
} from './router.js';
import { staffNotificationsHandlers } from './staff-notifications.handlers.js';

const STAFF_NOTIFICATIONS_DEPENDENCIES = Symbol('STAFF_NOTIFICATIONS_DEPENDENCIES');

/**
 * Binds `staff_alert_type.*` and `staff_notification_preference.*` (F05.13) and the inbox
 * `staff_notification.*` (F25.9), and runs the notification router.
 */
@Module({})
export class StaffNotificationsModule
  implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown
{
  readonly #log = new Logger(StaffNotificationsModule.name);
  #jobs: RunningJobs[] = [];

  constructor(
    @Inject(OperationHandlers) private readonly handlers: OperationHandlers,
    @Inject(STAFF_NOTIFICATIONS_DEPENDENCIES) private readonly deps: StaffNotificationsDependencies,
    @Optional() @Inject(SERVER_MESSAGES) private readonly messages?: ServerMessages,
  ) {}

  static forRoot(options: Partial<StaffNotificationsDependencies> = {}): DynamicModule {
    return {
      module: StaffNotificationsModule,
      providers: [
        {
          provide: STAFF_NOTIFICATIONS_DEPENDENCIES,
          useValue: resolveStaffNotifications(options),
        },
      ],
    };
  }

  onModuleInit(): void {
    const h = staffNotificationsHandlers(this.deps, this.messages);
    this.handlers.implement(staffAlertTypeList, h.types);
    this.handlers.implement(staffNotificationPreferenceList, h.list);
    this.handlers.implement(staffNotificationPreferenceUpdate, h.update);
    this.handlers.implement(staffNotificationPreferenceReset, h.reset);
    this.handlers.implement(staffNotificationPreferenceTest, h.test);
    const inbox = inboxHandlers();
    this.handlers.implement(staffNotificationList, inbox.list);
    this.handlers.implement(staffNotificationCountUnread, inbox.countUnread);
    this.handlers.implement(staffNotificationMarkRead, inbox.markRead);
    this.handlers.implement(staffNotificationMarkUnread, inbox.markUnread);
    this.handlers.implement(staffNotificationArchive, inbox.archive);
    this.handlers.implement(staffNotificationUnarchive, inbox.unarchive);
  }

  onApplicationBootstrap(): void {
    const connection = this.deps.jobsConnection;
    if (!connection) return;
    const options = {
      connection,
      onError: (error: unknown) => {
        this.#log.error(error instanceof Error ? error.stack : String(error));
      },
    };
    this.#jobs = [
      startJobProcessor(STAFF_ALERTS_JOB, () => staffAlertsTick(this.deps, this.messages), options),
      startJobProcessor(
        STAFF_ALERTS_SWEEP_JOB,
        () => staffAlertsSweep(this.deps, this.messages),
        options,
      ),
    ];
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.#jobs.map((job) => job.stop()));
  }
}
