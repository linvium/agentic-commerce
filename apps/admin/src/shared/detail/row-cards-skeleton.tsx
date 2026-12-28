import { SkeletonRegion } from '../ui';
import { TextShape } from './skeleton-shapes';

/** A list of bordered rows, a name over its figures, that is pending. */
export function RowCardsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <SkeletonRegion className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, index) => (
        // Placeholders have no identity and never reorder.
        <div
          key={index}
          className="border-border bg-panel flex flex-col gap-1 rounded-lg border p-3 text-sm"
        >
          <TextShape className={index % 2 === 0 ? 'w-48 max-w-full' : 'w-36'} />
          <TextShape className="w-64 max-w-full" />
        </div>
      ))}
    </SkeletonRegion>
  );
}
