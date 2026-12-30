import { createFileRoute } from '@tanstack/react-router';
import { emailLinkSearchSchema, UnlockPage } from '../features/auth';

export const Route = createFileRoute('/unlock')({
  validateSearch: emailLinkSearchSchema,
  component: UnlockRoute,
});

function UnlockRoute() {
  const { api } = Route.useRouteContext();
  const { token } = Route.useSearch();
  return <UnlockPage api={api} token={token} />;
}
