import { Skeleton, SkeletonRegion } from '../ui';
import { TextShape } from './skeleton-shapes';

const WIDTHS = ['w-32', 'w-20', 'w-24', 'w-16'] as const;

type TableSkeletonProps = {
  /** The column headers, known before the data; a number draws placeholders for them. */
  headers: readonly string[] | number;
  rows?: number;
  className?: string;
};

/** A plain table (no selection column) whose rows are pending. */
export function TableSkeleton({ headers, rows = 4, className }: TableSkeletonProps) {
  const columns = Array.from(
    { length: typeof headers === 'number' ? headers : headers.length },
    (_, index) => index,
  );
  return (
    <SkeletonRegion {...(className === undefined ? {} : { className })}>
      <table className="w-full text-left text-sm">
        <thead className="text-muted-fg border-border border-b text-xs">
          <tr>
            {columns.map((column) => (
              <th key={column} className="px-3 py-2 font-medium">
                {typeof headers === 'number' ? <TextShape className="w-16" /> : headers[column]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, row) => (
            // Placeholder rows have no identity and never reorder.
            <tr key={row} className="border-border h-11 border-b">
              {columns.map((column) => (
                <td key={column} className="px-3">
                  <Skeleton className={`h-3 ${WIDTHS[(row + column) % WIDTHS.length] ?? 'w-24'}`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </SkeletonRegion>
  );
}

/** Lines of text that are pending: a short list or a paragraph inside a sheet or a card. */
export function LinesSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <SkeletonRegion className={`flex flex-col gap-2 ${className ?? ''}`}>
      {Array.from({ length: lines }, (_, index) => (
        <TextShape key={index} className={index % 2 === 0 ? 'w-64 max-w-full' : 'w-40'} />
      ))}
    </SkeletonRegion>
  );
}
