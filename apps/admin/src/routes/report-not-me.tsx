import { createFileRoute } from '@tanstack/react-router';
import { emailLinkSearchSchema, ReportNotMePage } from '../features/auth';

export const Route = createFileRoute('/report-not-me')({
  validateSearch: emailLinkSearchSchema,
  component: ReportNotMeRoute,
});

function ReportNotMeRoute() {
  const { api } = Route.useRouteContext();
  const { token } = Route.useSearch();
  return <ReportNotMePage api={api} token={token} />;
}
