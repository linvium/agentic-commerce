import { useQuery } from '@tanstack/react-query';
import { useT } from '../../../shared/i18n';
import type { FieldControlProps } from '../../../shared/settings';
import { Combobox } from '../../../shared/ui';
import { eventTypesQuery } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { webhookMessages as m } from '../lib/messages';

type EventSelectProps = Partial<FieldControlProps> & {
  label: string;
  /** '' for none. */
  value: string;
  onChange: (event: string) => void;
  /** Names the choice of no event; without it an event has to be chosen. */
  noneLabel?: string;
};

/** One event type of the catalog that the person may receive. */
export function EventSelect({ label, value, onChange, noneLabel, ...control }: EventSelectProps) {
  const t = useT();
  const { client, dashboard } = useEnvironment();
  const events = useQuery(eventTypesQuery(client)).data?.items ?? [];
  const options = events
    .filter(
      (event) =>
        event.is_webhook_subscribable && dashboard.permissions.includes(event.required_permission),
    )
    .map((event) => ({ value: event.type, label: event.type, hint: event.description }));
  return (
    <Combobox
      {...control}
      label={label}
      options={[
        ...(noneLabel === undefined ? [] : [{ value: '', label: noneLabel, hint: undefined }]),
        ...options,
      ]}
      value={value === '' && noneLabel === undefined ? [] : [value]}
      emptyLabel={t(m.test.noEvent)}
      onChange={(next) => {
        onChange(next[0] ?? '');
      }}
    />
  );
}
