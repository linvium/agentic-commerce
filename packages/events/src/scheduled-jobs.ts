import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';

/**
 * Scheduled jobs (F04 §8.8, 04 §2: "scheduled jobs" live in the worker). The *schedule* belongs to
 * the worker; the *work* belongs to the module that owns it and runs in a process that already has
 * the module's dependencies (mailer, audit writer, access cache). The two meet on a BullMQ queue:
 *
 * - the worker calls `scheduleJobs` with `{ name, everyMs }` (see `apps/worker/src/jobs`), which
 *   keeps one repeating job per name in Redis, however many workers run;
 * - the owning module calls `startJobProcessor(name, run, …)` in its process (for example the
 *   API process for the member sweeper). Several instances share the queue, so a tick runs once.
 *
 * A job is at-least-once and must be idempotent; a missed tick is made up by the next one.
 */
export type ScheduledJob = {
  /** Stable, unique name, `<module>.<job>`, e.g. `members.sweep`. */
  name: string;
  everyMs: number;
};

/** The queue of a scheduled job (BullMQ queue names cannot contain ':'). */
export function jobQueueName(name: string): string {
  return `jobs.${name}`;
}

export type RunningJobs = { stop: () => Promise<void> };

/** How often a worker looks whether Redis still has every schedule. */
const SCHEDULE_CHECK_MS = 60_000;

/**
 * Registers (or updates) the repeating jobs, and puts back the ones Redis lost: it can restart
 * empty while the worker runs, and without its schedules no email or sync would go out again.
 * Returns a handle that closes the queues.
 */
export async function scheduleJobs(
  connection: Redis,
  jobs: readonly ScheduledJob[],
  options: { checkEveryMs?: number; onError?: (error: unknown) => void } = {},
): Promise<RunningJobs> {
  const queues = jobs.map((job) => ({
    job,
    queue: new Queue(jobQueueName(job.name), { connection }),
  }));
  const schedule = ({ job, queue }: (typeof queues)[number]) =>
    queue.upsertJobScheduler(
      job.name,
      { every: job.everyMs },
      { name: job.name, opts: { removeOnComplete: true, removeOnFail: 50, attempts: 1 } },
    );
  await Promise.all(queues.map(schedule));

  let checking = false;
  const check = async () => {
    if (checking) return;
    checking = true;
    try {
      // Only what is missing: registering a schedule again would move its next tick.
      for (const entry of queues) {
        if (!(await entry.queue.getJobScheduler(entry.job.name))) await schedule(entry);
      }
    } catch (error) {
      options.onError?.(error);
    } finally {
      checking = false;
    }
  };
  const timer = setInterval(() => {
    void check();
  }, options.checkEveryMs ?? SCHEDULE_CHECK_MS);
  return {
    stop: async () => {
      clearInterval(timer);
      await Promise.all(queues.map(({ queue }) => queue.close()));
    },
  };
}

/** Runs one job's ticks in this process. A failed tick is reported and left for the next one. */
export function startJobProcessor(
  name: string,
  run: () => Promise<unknown>,
  options: { connection: Redis; onError?: (error: unknown) => void },
): RunningJobs {
  const worker = new Worker(
    jobQueueName(name),
    async () => {
      await run();
    },
    { connection: options.connection, concurrency: 1 },
  );
  worker.on('error', (error) => options.onError?.(error));
  worker.on('failed', (_job, error) => options.onError?.(error));
  return { stop: () => worker.close() };
}
