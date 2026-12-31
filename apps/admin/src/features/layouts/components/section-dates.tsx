import { Card } from '../../../shared/form';
import { useFormat, useT } from '../../../shared/i18n';
import { DateTimeInput } from '../../../shared/inputs';
import { StatusBadge } from '../../../shared/ui';
import type { LayoutEditor } from '../hooks/use-layout-editor';
import { WINDOW, windowOf, type SectionNode } from '../lib/draft';
import { layoutsMessages as m } from '../lib/messages';
import { FieldFrame } from './field-frame';

/** "When it shows" (F27 §12.3): the dates between which the shop shows the section. */
export function SectionDates({
  section,
  editor,
  disabled,
  timeZone,
}: {
  section: SectionNode;
  editor: LayoutEditor;
  disabled: boolean;
  timeZone: string;
}) {
  const t = useT();
  const dates = windowOf(section, editor.edits);
  const problems = editor.problems.byNode[section.id] ?? {};
  // Both ends may be typed in any order, so only a finished pair is judged.
  const reversed =
    dates.from !== null &&
    dates.until !== null &&
    Date.parse(dates.until) <= Date.parse(dates.from);
  const ends = [
    { key: WINDOW.from, label: t(m.dates.from), value: dates.from, problem: problems[WINDOW.from] },
    {
      key: WINDOW.until,
      label: t(m.dates.until),
      value: dates.until,
      problem: reversed ? t(m.dates.reversed) : problems[WINDOW.until],
    },
  ];
  return (
    <Card title={t(m.dates.title)} description={t(m.dates.help)}>
      <div className="grid gap-4 sm:grid-cols-2">
        {ends.map(({ key, label, value, problem }) => (
          <FieldFrame key={key} label={label} problem={problem}>
            <DateTimeInput
              mode="datetime"
              label={label}
              value={value ?? ''}
              timeZone={timeZone}
              disabled={disabled}
              invalid={problem !== undefined}
              onChange={(next) => {
                editor.setField(section, key, next === '' ? null : next);
              }}
            />
          </FieldFrame>
        ))}
      </div>
    </Card>
  );
}

/** What the row of a section says about its dates; nothing for one that always shows. */
export function SectionDatesBadge({
  section,
  editor,
  now,
  timeZone,
}: {
  section: SectionNode;
  editor: LayoutEditor;
  now: number;
  timeZone: string;
}) {
  const t = useT();
  const format = useFormat();
  const shown = (time: string) => format.dateTime(time, undefined, timeZone);
  const { from, until } = windowOf(section, editor.edits);
  if (until !== null && Date.parse(until) <= now) {
    return <StatusBadge tone="neutral">{t(m.dates.ended)}</StatusBadge>;
  }
  if (from !== null && Date.parse(from) > now) {
    return <StatusBadge tone="info">{t(m.dates.starts, { time: shown(from) })}</StatusBadge>;
  }
  return until === null ? null : (
    <StatusBadge tone="ok">{t(m.dates.ends, { time: shown(until) })}</StatusBadge>
  );
}
