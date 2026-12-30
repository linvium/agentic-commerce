import { createFileRoute } from '@tanstack/react-router';
import { emailLinkSearchSchema, RevertEmailChangePage } from '../features/auth';

export const Route = createFileRoute('/revert-email-change')({
  validateSearch: emailLinkSearchSchema,
  component: RevertEmailChangeRoute,
});

function RevertEmailChangeRoute() {
  const { api } = Route.useRouteContext();
  const { token } = Route.useSearch();
  return <RevertEmailChangePage api={api} token={token} />;
}
