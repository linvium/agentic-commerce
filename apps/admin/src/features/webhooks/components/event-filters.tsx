import { useId } from 'react';
import { useT } from '../../../shared/i18n';
import { SettingsField } from '../../../shared/settings';
import { Button, Textarea } from '../../../shared/ui';
import type { EndpointForm, Problems } from '../lib/endpoint-form';
import { webhookMessages as m } from '../lib/messages';

const EXAMPLE = '{"data.status":{"eq":"paid"}}';

/** One JSON filter per chosen event (F04 §8.10); without one every such event is sent. */
export function EventFilters({
  form,
  problems,
  disabled,
  onChange,
}: {
  form: EndpointForm;
  problems: Problems;
  disabled: boolean;
  onChange: (filters: Record<string, string>) => void;
}) {
  const t = useT();
  const id = useId();
  return (
    <section aria-label={t(m.form.filters)} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t(m.form.filters)}</h3>
      <ul className="divide-border border-border divide-y rounded-md border">
        {form.events.map((event) => {
          const text = form.filters[event];
          const problem = problems[`filters.${event}`];
          return (
            <li key={event} className="flex flex-col gap-2 px-3 py-2">
              <span className="flex items-center justify-between gap-3">
                <code className="text-xs">{event}</code>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  aria-label={`${t(text === undefined ? m.form.addFilter : m.form.removeFilter)}: ${event}`}
                  onClick={() => {
                    onChange(
                      text === undefined
                        ? { ...form.filters, [event]: '' }
                        : Object.fromEntries(
                            Object.entries(form.filters).filter(([other]) => other !== event),
                          ),
                    );
                  }}
                >
                  {t(text === undefined ? m.form.addFilter : m.form.removeFilter)}
                </Button>
              </span>
              {text === undefined ? null : (
                <SettingsField
                  id={`${id}-${event}`}
                  label={t(m.form.filterFor, { event })}
                  hideLabel
                  help={t(m.form.filterHelp, { example: EXAMPLE })}
                  error={problem ? t(problem.message, problem.params) : undefined}
                >
                  {(control) => (
                    <Textarea
                      {...control}
                      rows={4}
                      className="num text-xs"
                      disabled={disabled}
                      value={text}
                      onChange={(change) => {
                        onChange({ ...form.filters, [event]: change.target.value });
                      }}
                    />
                  )}
                </SettingsField>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
