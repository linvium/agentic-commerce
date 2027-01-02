import type { DuplicateSignal } from '@commerce/contracts';
import { Chip } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { mergeMessages } from '../lib/merge-messages';

/** Why two customers look like one person (§8.8). */
export function SignalChips({ signals }: { signals: readonly DuplicateSignal[] }) {
  const t = useT();
  return (
    <span className="flex flex-wrap gap-1.5">
      {signals.map((signal) => (
        <Chip key={signal}>{t(mergeMessages.signals[signal])}</Chip>
      ))}
    </span>
  );
}
