import { useT } from '../i18n';
import { PageHeader, Skeleton } from '../ui';
import { defaultColumnKeys, resolveColumns } from './columns';
import { labelOf, type AnyListDefinition } from './definition';
import { usePhone } from '../hooks/use-viewport';
import { SkeletonCards, SkeletonRows } from './skeleton-rows';

/** A list route that is pending: its title, the filter row and the table as `ListPage` draws them. */
export function ListPageSkeleton({ definition }: { definition: AnyListDefinition }) {
  const t = useT();
  const phone = usePhone();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title={t(definition.title)} />
      <div
        aria-hidden="true"
        className="bg-bg border-border flex shrink-0 items-center gap-2 border-b px-4 py-2"
      >
        <Skeleton className="h-7 w-64 max-w-full rounded-md" />
        <Skeleton className="h-7 w-20 rounded-md" />
      </div>
      {phone ? (
        <SkeletonCards />
      ) : (
        <SkeletonRows
          columns={resolveColumns(definition, defaultColumnKeys(definition))}
          headerOf={(column) => labelOf(t, column)}
          footer
        />
      )}
    </div>
  );
}
