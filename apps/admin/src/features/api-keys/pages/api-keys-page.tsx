import { callOperation } from '@commerce/api-client';
import { apiKeyRevoke, type ApiKey } from '@commerce/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { useAccess } from '../../../shared/access';
import { useT } from '../../../shared/i18n';
import { itemHandlers, ListPage, type ListSearch } from '../../../shared/list';
import { ConfirmDialog, useFailureToast, useToast } from '../../../shared/ui';
import { apiKeyQuery, invalidateKeys } from '../api/queries';
import { CreateKeyDialog, EditKeyDialog } from '../components/key-dialog';
import { KeySheet } from '../components/key-sheet';
import { RotateDialog } from '../components/rotate-dialog';
import { SecretDialog } from '../components/secret-dialog';
import { useEnvironment } from '../hooks/use-environment';
import { apiKeysList } from '../lib/keys-list';
import { apiKeyMessages as m } from '../lib/messages';
import { isLive } from '../lib/present';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/settings/developers/api-keys');

type Asking = { action: 'rotate' | 'revoke'; key: ApiKey };
type Created = { key: ApiKey; token: string };

/** `Settings › API keys` (F04 §12.2). */
export function ApiKeysPage() {
  const t = useT();
  const toast = useToast();
  const failed = useFailureToast();
  const queryClient = useQueryClient();
  const { can } = useAccess();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { client, environmentId, dashboard, base } = useEnvironment();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const change = (patch: Partial<ListSearch>) => {
    void navigate({ search: (previous) => ({ ...previous, ...patch }) });
  };
  const items = itemHandlers(search.item, change);
  const openId = search.item === 'new' ? undefined : search.item;
  // The edit dialog reads the key the sheet under it has already fetched.
  const editing = openId !== undefined && search.edit === '1';
  const found = useQuery({ ...apiKeyQuery(client, openId ?? ''), enabled: editing }).data;
  const edited = editing ? found : undefined;
  const close = () => {
    setAsking(null);
  };
  const revoke = async (key: ApiKey) => {
    try {
      await callOperation(client, apiKeyRevoke, { id: key.id });
      toast.show({ message: t(m.revoke.done) });
    } catch (error) {
      failed(error);
    }
    await invalidateKeys(queryClient);
  };
  const ask = (action: Asking['action']) => (key: ApiKey) => {
    // A key that ended has nothing left to replace or revoke: its sheet says so.
    if (isLive(key)) setAsking({ action, key });
    else items.onOpenItem(key.id);
  };
  const definition = apiKeysList({
    onRotate: ask('rotate'),
    onRevoke: ask('revoke'),
    onEdit: (key) => {
      if (isLive(key)) items.onEdit(key.id);
      else items.onOpenItem(key.id);
    },
    onCopyId: (key) => {
      void navigator.clipboard.writeText(key.id).then(() => {
        toast.show({ message: t(m.actions.idCopied) });
      });
    },
  });

  return (
    <>
      <ListPage
        definition={definition}
        search={search}
        onSearchChange={change}
        environmentId={environmentId}
        environmentType={dashboard.environment.type}
        base={base}
        formatting={{
          locale: dashboard.i18n.formatting_locale,
          timeZone: dashboard.store_settings.timezone,
        }}
        onOpen={(href) => {
          const id = new URL(href, window.location.origin).searchParams.get('item');
          if (id !== null) items.onOpenItem(id);
        }}
      />
      {search.item === 'new' && can('api_keys:write') && created === null ? (
        <CreateKeyDialog
          onClose={items.onClose}
          onCreated={(next) => {
            setCreated(next);
          }}
        />
      ) : null}
      {openId !== undefined ? (
        <KeySheet
          key={openId}
          id={openId}
          onClose={items.onClose}
          onEdit={(key) => {
            items.onEdit(key.id);
          }}
          onRotate={ask('rotate')}
          onRevoke={ask('revoke')}
        />
      ) : null}
      {edited && can('api_keys:write') ? (
        <EditKeyDialog key={`edit-${edited.id}`} apiKey={edited} onClose={items.onCloseForm} />
      ) : null}
      {asking?.action === 'rotate' ? (
        <RotateDialog
          apiKey={asking.key}
          onClose={close}
          onRotated={(next) => {
            close();
            setCreated(next);
          }}
        />
      ) : null}
      {asking?.action === 'revoke' ? (
        <ConfirmDialog
          open
          destructive
          onOpenChange={close}
          title={t(m.revoke.title, { name: asking.key.name })}
          body={t(m.revoke.body)}
          confirmLabel={t(m.actions.revoke)}
          // BR-F25-06: in production the name has to be typed.
          {...(dashboard.environment.type === 'production' ? { typedPhrase: asking.key.name } : {})}
          onConfirm={() => void revoke(asking.key)}
        />
      ) : null}
      {created ? (
        <SecretDialog
          token={created.token}
          readableLater={created.key.kind === 'publishable'}
          onClose={() => {
            setCreated(null);
            items.onOpenItem(created.key.id);
          }}
        />
      ) : null}
    </>
  );
}
