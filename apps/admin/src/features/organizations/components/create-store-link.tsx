import { Link } from '@tanstack/react-router';
import { useT } from '../../../shared/i18n';
import { useOrg } from '../../../shared/org-access';
import { Button } from '../../../shared/ui';
import { orgLayoutMessages } from '../layout-messages';

/** "Create store", for members who may create one. */
export function CreateStoreLink({ orgSlug }: { orgSlug: string }) {
  const t = useT();
  if (!useOrg(orgSlug).can('org.stores:write')) return null;
  return (
    <Button asChild variant="primary">
      <Link to="/o/$orgSlug/stores/new" params={{ orgSlug }}>
        {t(orgLayoutMessages.createStore)}
      </Link>
    </Button>
  );
}
