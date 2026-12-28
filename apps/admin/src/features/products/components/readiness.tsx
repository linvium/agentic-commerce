import { useT } from '../../../shared/i18n';
import { StatusBadge } from '../../../shared/ui';
import { editorMessages as m } from '../lib/editor-messages';
import type { ReadinessIssue } from '../lib/readiness';

type ChannelName = (id: string) => string;

function issueText(t: ReturnType<typeof useT>, issue: ReadinessIssue, channelName: ChannelName) {
  switch (issue.kind) {
    case 'required_attributes':
      return t(m.readiness.requiredAttributes, { count: issue.count });
    case 'no_media':
      return t(m.readiness.noMedia);
    case 'no_channel':
      return t(m.readiness.noChannel);
    case 'no_price':
      return t(m.readiness.noPrice, { channel: channelName(issue.channel) });
  }
}

/** "Ready" (green) or "n issues" (amber). */
export function ReadinessBadge({ issues }: { issues: readonly ReadinessIssue[] }) {
  const t = useT();
  return (
    <StatusBadge tone={issues.length === 0 ? 'ok' : 'warn'}>
      {issues.length === 0 ? t(m.readiness.ready) : t(m.readiness.issues, { count: issues.length })}
    </StatusBadge>
  );
}

export function ReadinessList({
  issues,
  channelName,
}: {
  issues: readonly ReadinessIssue[];
  channelName: ChannelName;
}) {
  const t = useT();
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {issues.length === 0 ? <li>{t(m.readiness.ready)}</li> : null}
      {issues.map((issue) => (
        <li
          key={`${issue.kind}:${'channel' in issue ? issue.channel : ''}`}
          className="flex items-start gap-2"
        >
          <span aria-hidden="true" className="bg-warn-dot mt-1.5 size-1.5 shrink-0 rounded-full" />
          {issueText(t, issue, channelName)}
        </li>
      ))}
    </ul>
  );
}
