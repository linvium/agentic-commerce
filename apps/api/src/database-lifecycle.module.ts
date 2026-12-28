import { Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import { closeDatabase } from '@commerce/db';

/**
 * Closes the database pools when the application shuts down.
 *
 * Nest runs shutdown hooks from the root module towards its dependencies, and global modules
 * last. The pools must outlive every module that stops job workers or timers in its own hook:
 * a job still waiting for a pooled connection when the pool ends is never answered, so its
 * worker never closes and the process never exits. Hence a global module, not AppModule.
 */
@Global()
@Module({})
export class DatabaseLifecycleModule implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await closeDatabase();
  }
}
