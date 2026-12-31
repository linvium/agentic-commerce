import type { EnvironmentMaintenance } from '@commerce/contracts';
import { Link } from '@tanstack/react-router';
import { useFormat, useT } from '../../../shared/i18n';
import { maintenanceMessages as m } from '../lib/messages';

type MaintenanceBannerProps = {
  maintenance: EnvironmentMaintenance;
  location: { orgSlug: string; storeSlug: string; envSlug: string };
  timeZone: string;
};

/** On every page of a closed shop, so that nobody forgets to open it again (BR-F02-57). */
export function MaintenanceBanner({ maintenance, location, timeZone }: MaintenanceBannerProps) {
  const t = useT();
  const format = useFormat();
  const { expected_end_at: end } = maintenance;
  return (
    <div
      role="status"
      className="bg-bad-bg text-bad-fg border-bad-dot flex min-h-8 flex-wrap items-center justify-center gap-x-2 border-b px-3 py-1 text-xs font-medium"
    >
      <span>
        {end === null
          ? t(m.banner.text)
          : t(m.banner.textUntil, { time: format.dateTime(end, undefined, timeZone) })}
      </span>
      <Link
        to="/$orgSlug/$storeSlug/$envSlug/settings/maintenance"
        params={location}
        className="underline"
      >
        {t(m.banner.link)}
      </Link>
    </div>
  );
}
