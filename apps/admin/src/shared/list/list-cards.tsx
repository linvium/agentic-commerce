import type { ApiClientOptions } from '@commerce/api-client';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { MoreVertical } from 'lucide-react';
import { useAccess } from '../access';
import { useT } from '../i18n';
import { Button } from '../ui';
import { ColumnValue, valueAt } from './cells';
import type {
  CellContext,
  ListColumn,
  ListDefinition,
  ListRow,
  RowActionDef,
  RowButton,
} from './definition';
import { listMessages } from './messages';

/** What a card shows under its title; more would make the list a page of forms. */
const MAX_DETAILS = 4;

type ListCardsProps<Row extends ListRow> = {
  definition: ListDefinition<Row>;
  columns: readonly ListColumn[];
  rows: readonly Row[];
  base: string;
  /** What the cells need besides the row and its link. */
  cell: Omit<CellContext, 'href'>;
  api: ApiClientOptions;
  /** Fetches a row's record ahead of the tap. */
  onPreload?: ((href: string) => void) | undefined;
  rowButton?: RowButton<Row> | undefined;
  onRowOpen?: ((row: Row) => void) | undefined;
};

/** The parts of a card, from the visible columns: what each is follows from its type. */
function layoutOf(columns: readonly ListColumn[]) {
  const title =
    columns.find((column) => column.type === 'link') ??
    columns.find((column) => column.type === 'custom') ??
    columns[0];
  const rest = columns.filter((column) => column !== title);
  const amount = rest.find((column) => column.type === 'money');
  return {
    title,
    amount,
    statuses: rest.filter((column) => column.type === 'status'),
    details: rest.filter((column) => column !== amount && column.type !== 'status'),
  };
}

/**
 * The list on a phone (F25 §12.20): one card per row with its title, amount, statuses and a few
 * details. A tap opens the record. Selecting rows and editing in place stay on larger screens.
 */
export function ListCards<Row extends ListRow>({
  definition,
  columns,
  rows,
  base,
  cell,
  api,
  onPreload,
  rowButton,
  onRowOpen,
}: ListCardsProps<Row>) {
  const t = useT();
  const { can } = useAccess();
  const { title, amount, statuses, details } = layoutOf(columns);
  const actions = (definition.rowActions ?? []).filter((action) => can(action.permission));
  return (
    <ul
      aria-label={t(listMessages.tableLabel, { resource: t(definition.resourceName) })}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      {rows.map((row) => {
        const href = definition.rowHref(row, base);
        const context: CellContext = {
          ...cell,
          href,
          ...(onRowOpen
            ? {
                onOpen: () => {
                  onRowOpen(row);
                },
              }
            : {}),
        };
        const has = (column: ListColumn) => {
          const value = valueAt(row, column.key);
          return (
            column.render !== undefined || (value !== null && value !== undefined && value !== '')
          );
        };
        const shown = statuses.filter(has);
        return (
          <li
            key={row.id}
            className="border-border active:bg-row-hover relative flex flex-col gap-1.5 border-b px-4 py-3 text-sm"
          >
            {/* The whole card is the link; what can be pressed inside lies above it. */}
            <a
              href={href}
              aria-label={definition.rowLabel(row)}
              className="absolute inset-0"
              onTouchStart={() => {
                onPreload?.(href);
              }}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                context.onOpen(href);
              }}
            />
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 font-medium break-words">
                {title ? <ColumnValue column={title} row={row} context={context} /> : null}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {amount ? <ColumnValue column={amount} row={row} context={context} /> : null}
                {rowButton ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={rowButton.label(row)}
                    className="relative -my-1.5"
                    onClick={() => {
                      rowButton.onPress(row);
                    }}
                  >
                    <rowButton.icon aria-hidden="true" className="size-4" />
                  </Button>
                ) : null}
                {actions.length > 0 ? (
                  <RowMenu
                    row={row}
                    label={t(listMessages.rowActions, { row: definition.rowLabel(row) })}
                    actions={actions}
                    api={api}
                  />
                ) : null}
              </span>
            </div>
            {shown.length > 0 ? (
              <span className="flex flex-wrap gap-1.5">
                {shown.map((column) => (
                  <ColumnValue key={column.key} column={column} row={row} context={context} />
                ))}
              </span>
            ) : null}
            <dl className="text-muted-fg grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
              {details
                .filter(has)
                .slice(0, MAX_DETAILS)
                .map((column) => (
                  <div key={column.key} className="contents">
                    <dt>{column.labelText ?? t(column.label)}</dt>
                    <dd className="text-fg min-w-0 break-words">
                      <ColumnValue column={column} row={row} context={context} />
                    </dd>
                  </div>
                ))}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

type RowMenuProps<Row extends ListRow> = {
  row: Row;
  label: string;
  actions: readonly RowActionDef<Row>[];
  api: ApiClientOptions;
};

function RowMenu<Row extends ListRow>({ row, label, actions, api }: RowMenuProps<Row>) {
  const t = useT();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className="relative -my-1.5 -mr-2">
          <MoreVertical aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="bg-bg border-border z-50 min-w-44 rounded-lg border p-1 shadow-lg"
        >
          {actions.map((action) => (
            <DropdownMenu.Item
              key={action.key}
              onSelect={() => {
                void action.run(row, { api });
              }}
              className="data-[highlighted]:bg-subtle flex min-h-10 cursor-pointer items-center rounded-md px-3 text-sm outline-none"
            >
              {t(action.label)}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
