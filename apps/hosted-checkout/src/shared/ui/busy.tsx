'use client';

import { useSyncExternalStore } from 'react';
import type { Closed } from '../../lib/api';
import { m } from '../../lib/messages';
import { formattingLocale, translator, type UiMessages } from '../../lib/translate';
import { PageLanguage } from './page-language';

type BusyProps = {
  ui: UiMessages;
  again?: string;
  /** The merchant closed the store for a while (F02 BR-F02-57). */
  closed?: Closed | null;
  /** The shopper comes back from the payment page. */
  paid?: boolean;
};

/**
 * The store's API did not answer (§13), or the store is closed: nothing is known to be wrong with
 * the link, so the shopper gets another try, of this address (its handoff fragment included) or of
 * `again`.
 */
export function Busy({ ui, again, closed = null, paid = false }: BusyProps) {
  const t = translator(ui);
  return (
    <main className="hc-center" lang={ui.locale}>
      <PageLanguage locale={ui.locale} />
      <h1>{t.t(closed ? m.closed : m.busy)}</h1>
      {closed === null ? (
        <p role="alert">{t.t(m.busy_text)}</p>
      ) : (
        <>
          <p className="hc-lines">{closed.message ?? t.t(m.closed_text)}</p>
          <ExpectedOpening ui={ui} time={closed.expectedEnd} />
          {paid ? <p>{t.t(m.closed_paid)}</p> : null}
        </>
      )}
      <button
        className="hc-button"
        type="button"
        onClick={() => {
          if (again === undefined) window.location.reload();
          else window.location.replace(again);
        }}
      >
        {t.t(m.try_again)}
      </button>
    </main>
  );
}

const never = () => () => undefined;

/** On the shopper's own clock, which only the browser knows; a time that has passed says nothing. */
function ExpectedOpening({ ui, time }: { ui: UiMessages; time: string | null }) {
  const shown = useSyncExternalStore(
    never,
    () => {
      const at = time === null ? Number.NaN : Date.parse(time);
      if (Number.isNaN(at) || at <= Date.now()) return null;
      return new Intl.DateTimeFormat(formattingLocale(ui.locale), {
        day: 'numeric',
        // Bosnian borrows the Croatian formats (browsers have none of its own), whose month names
        // are not Bosnian: "siječnja" for January.
        month: ui.locale.startsWith('bs') ? 'numeric' : 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(at);
    },
    () => null,
  );
  return shown === null ? null : <p>{translator(ui).t(m.closed_until, { time: shown })}</p>;
}
