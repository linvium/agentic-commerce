import { Skeleton, SkeletonRegion } from '../ui';
import type { ListColumn } from './definition';

const WIDTHS = ['w-24', 'w-32', 'w-20', 'w-16'] as const;
const ROW: Record<'compact' | 'comfortable', string> = { compact: 'h-11', comfortable: 'h-14' };

type SkeletonRowsProps = {
  /** The list's columns, when known: their headers show at once. */
  columns?: readonly Pick<ListColumn, 'key' | 'label' | 'labelText' | 'align' | 'sortable'>[];
  /** Header label of a column; needed with `columns`. */
  headerOf?: (column: Pick<ListColumn, 'label' | 'labelText'>) => string;
  density?: 'compact' | 'comfortable';
  rows?: number;
  /** A pinned footer of the pagination's height. */
  footer?: boolean;
};

/** A table whose rows are pending: the head and rows of `ListTable`, the footer of `Pagination`. */
export function SkeletonRows({
  columns,
  headerOf,
  density = 'compact',
  rows = 12,
  footer = false,
}: SkeletonRowsProps) {
  const cells = columns ?? WIDTHS.map((width) => ({ key: width, align: undefined }));
  return (
    <SkeletonRegion className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-hidden">
        <table className="w-full border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr>
              <th className="border-border bg-panel w-10 border-b py-2 pr-0 pl-4">
                {/* Inline and 1px below the baseline, like the Checkbox button, so the head is as tall. */}
                <Skeleton className="inline-block size-4 rounded-sm align-[-1px]" />
              </th>
              {columns && headerOf
                ? columns.map((column) => (
                    <th
                      key={column.key}
                      className={`text-muted-fg border-border bg-panel border-b px-3 py-2 text-xs font-medium whitespace-nowrap ${column.align === 'right' ? 'text-right' : ''}`}
                    >
                      {/* The box of the sort button, so the head is as tall as the loaded one. */}
                      <span className="inline-flex items-center gap-1">
                        {headerOf(column)}
                        {column.sortable ? <span className="inline-block size-3" /> : null}
                      </span>
                    </th>
                  ))
                : cells.map((cell) => (
                    <th key={cell.key} className="border-border bg-panel border-b px-3 py-2">
                      <span className="flex h-4 items-center">
                        <Skeleton className="h-2.5 w-16" />
                      </span>
                    </th>
                  ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, row) => (
              // Placeholder rows have no identity and never reorder.
              <tr key={row} className={ROW[density]}>
                <td className="border-border w-10 border-b pr-0 pl-4">
                  <Skeleton className="size-4 rounded-sm" />
                </td>
                {cells.map((cell, index) => (
                  <td key={cell.key} className="border-border border-b px-3">
                    <Skeleton
                      className={`h-3 ${WIDTHS[(row + index) % WIDTHS.length] ?? 'w-24'} ${cell.align === 'right' ? 'ml-auto' : ''}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer ? (
        <div className="border-border bg-panel flex h-11 shrink-0 items-center border-t px-4">
          <Skeleton className="h-3 w-40" />
        </div>
      ) : null}
    </SkeletonRegion>
  );
}

/** The cards of the phone list while they are pending. */
export function SkeletonCards({ rows = 6 }: { rows?: number }) {
  return (
    <SkeletonRegion className="min-h-0 flex-1 overflow-hidden">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="border-border flex flex-col gap-2 border-b px-4 py-3">
          <div className="flex justify-between gap-3">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3.5 w-16" />
          </div>
          <Skeleton className="h-5 w-40 rounded-md" />
          <Skeleton className="h-3 w-48" />
        </div>
      ))}
    </SkeletonRegion>
  );
}
