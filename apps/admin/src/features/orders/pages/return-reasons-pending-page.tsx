import { DataTablePage } from '../../../shared/list';
import { useT } from '../../../shared/i18n';
import { PageHeader, Skeleton, SkeletonRegion } from '../../../shared/ui';
import { reasonMessages as m } from '../lib/settings-messages';

const COLUMNS = [
  'name',
  'code',
  'fault',
  'comment',
  'photo',
  'restock',
  'selectable',
  'active',
] as const;

/** Return and refund reasons while they load: the table with its headings and empty rows. */
export function ReturnReasonsPendingPage() {
  const t = useT();
  return (
    <DataTablePage>
      <PageHeader title={t(m.title)} />
      <SkeletonRegion className="flex min-h-0 flex-1 flex-col">
        <div className="bg-bg min-h-0 flex-1 overflow-hidden">
          <table className="data-table">
            <thead>
              <tr>
                {COLUMNS.map((column) => (
                  <th key={column}>{t(m.columns[column])}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 6 }, (_, row) => (
                // Placeholder rows have no identity and never reorder.
                <tr key={row}>
                  {COLUMNS.map((column) => (
                    <td key={column}>
                      <Skeleton className={column === 'name' ? 'h-3 w-40' : 'h-3 w-16'} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SkeletonRegion>
    </DataTablePage>
  );
}
