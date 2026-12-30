import { createFileRoute } from '@tanstack/react-router';
import { emailLinkSearchSchema, ConfirmEmailChangePage } from '../features/auth';

export const Route = createFileRoute('/confirm-email-change')({
  validateSearch: emailLinkSearchSchema,
  component: ConfirmEmailChangeRoute,
});

function ConfirmEmailChangeRoute() {
  const { api } = Route.useRouteContext();
  const { token } = Route.useSearch();
  return <ConfirmEmailChangePage api={api} token={token} />;
}
