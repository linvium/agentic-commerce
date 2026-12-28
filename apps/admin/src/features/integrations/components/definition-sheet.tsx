import type { ApiClientOptions } from '@commerce/api-client';
import { useQuery } from '@tanstack/react-query';
import { useFormat, useT } from '../../../shared/i18n';
import { Sheet, StatusBadge } from '../../../shared/ui';
import { integrationDefinitionQuery } from '../api/queries';
import { integrationCategoryMessages, integrationsMessages as m } from '../lib/messages';
import { ConnectButton, type ConnectTarget } from './catalog-view';
import { Chip, KeyValue, KeyValueList, SectionCard, SheetSkeleton } from '../../../shared/detail';
import { Globe, Info, Puzzle } from 'lucide-react';

type Props = {
  client: ApiClientOptions;
  environmentId: string;
  definitionKey: string | undefined;
  onClose: () => void;
  canWrite: boolean;
  target: ConnectTarget;
};

/** The detail of one catalog entry, from `integration_definition.get` (F24 §12.1 listing page). */
export function DefinitionSheet({
  client,
  environmentId,
  definitionKey,
  onClose,
  canWrite,
  target,
}: Props) {
  const t = useT();
  const format = useFormat();
  const { data: definition } = useQuery({
    ...integrationDefinitionQuery(client, environmentId, definitionKey ?? ''),
    enabled: definitionKey !== undefined,
  });
  return (
    <Sheet
      open={definitionKey !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={definition?.name ?? ''}
      {...(definition ? { description: definition.short_description } : {})}
      size="md"
      footer={
        definition ? (
          <ConnectButton definition={definition} canWrite={canWrite} target={target} />
        ) : undefined
      }
    >
      {definition ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-1">
            <StatusBadge tone={definition.provider_type === 'builtin' ? 'neutral' : 'info'}>
              {t(definition.provider_type === 'builtin' ? m.catalog.builtIn : m.catalog.app)}
            </StatusBadge>
            {definition.installed_count > 0 ? (
              <StatusBadge tone="ok">
                {t(m.catalog.installed, { count: definition.installed_count })}
              </StatusBadge>
            ) : null}
          </div>
          <p className="text-sm whitespace-pre-line">{definition.description}</p>
          <SectionCard hue="neutral" icon={Info} title={t(m.definition.details)}>
            <KeyValueList>
              <KeyValue label={t(m.definition.vendor)}>{definition.vendor}</KeyValue>
              <KeyValue label={t(m.definition.category)}>
                {t(integrationCategoryMessages[definition.category])}
              </KeyValue>
              <KeyValue label={t(m.definition.auth)}>
                {t(m.definition.auths[definition.auth_type])}
              </KeyValue>
              <KeyValue label={t(m.definition.testMode)}>
                {t(
                  definition.supports_test_mode
                    ? m.definition.testModeYes
                    : m.definition.testModeNo,
                )}
              </KeyValue>
            </KeyValueList>
          </SectionCard>
          <SectionCard hue="delivery" icon={Globe} title={t(m.definition.availability)}>
            <KeyValueList>
              <KeyValue label={t(m.definition.regions)}>{format.list(definition.regions)}</KeyValue>
              <KeyValue label={t(m.definition.countries)}>
                {definition.supported_countries
                  ? format.list(definition.supported_countries)
                  : t(m.definition.none)}
              </KeyValue>
              <KeyValue label={t(m.definition.currencies)}>
                {definition.supported_currencies
                  ? format.list(definition.supported_currencies)
                  : t(m.definition.none)}
              </KeyValue>
            </KeyValueList>
          </SectionCard>
          <SectionCard hue="neutral" icon={Puzzle} title={t(m.definition.capabilities)}>
            <div className="flex flex-wrap gap-1.5 px-4 py-3">
              {definition.capabilities.map((capability) => (
                <Chip key={capability} mono>
                  {capability}
                </Chip>
              ))}
            </div>
          </SectionCard>
          <div className="flex gap-4 text-sm">
            {definition.docs_url ? (
              <a
                href={definition.docs_url}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {t(m.definition.docs)}
              </a>
            ) : null}
            {definition.website_url ? (
              <a
                href={definition.website_url}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {t(m.definition.website)}
              </a>
            ) : null}
          </div>
        </div>
      ) : (
        <SheetSkeleton />
      )}
    </Sheet>
  );
}
