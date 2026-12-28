import { PageSkeleton } from '../../shared/detail';

/** The router's default pending state: a skeleton, shown at once while a route loads (FE-47). */
export function PendingPage() {
  return <PageSkeleton />;
}
