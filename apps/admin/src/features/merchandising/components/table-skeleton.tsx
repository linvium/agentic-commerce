import { Skeleton, SkeletonRegion } from '../../../shared/ui';

const WIDTHS = ['w-32', 'w-24', 'w-20', 'w-16'] as const;

/** One of the plain merchandising tables while it is pending: the real heads, bars for rows. */
export function TableSkeleton({ heads, rows = 6 }: { heads: readonly string[]; rows?: number }) {
  return (
    <SkeletonRegion className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-fg text-left">
            {heads.map((head) => (
              <th key={head} className="py-1 font-normal">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, row) => (
            // Placeholder rows have no identity and never reorder.
            <tr key={row} className="border-border border-t">
              {heads.map((head, index) => (
                <td key={head} className="h-9 pr-3">
                  <Skeleton className={`h-3 ${WIDTHS[(row + index) % WIDTHS.length] ?? 'w-24'}`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </SkeletonRegion>
  );
}
