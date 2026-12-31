import { callOperation, ApiRequestError, type ApiClientOptions } from '@commerce/api-client';
import {
  productActivate,
  productArchive,
  productDelete,
  productUnarchive,
  type Product,
} from '@commerce/contracts';
import { useMutation } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  useFailureToast,
} from '../../../shared/ui';
import { LayoutUsesNote } from '../../../shared/layout-uses';
import { editorMessages as m } from '../lib/editor-messages';
import { ChangeTypeDialog } from './editor/change-type-dialog';
import { DuplicateDialog } from './editor/duplicate-dialog';

type ProductActionsOptions = {
  client: ApiClientOptions;
  product: Product;
  base: string;
  canWrite: boolean;
  canPublish: boolean;
  canDelete: boolean;
  /** `inventory:adjust`: a duplicate may copy the stock locations. */
  canAdjustStock: boolean;
  /** Activate and unarchive sit in the menu, where the header's primary action is another one. */
  lifecycleInMenu?: boolean;
  onChanged: (product: Product) => void;
  onOpen: (href: string) => void;
  onHistory: () => void;
};

/**
 * The lifecycle and "More" actions of a product (§12.3), with their dialogs and notices, shared by
 * the product page and the editor.
 */
export function useProductActions({
  client,
  product,
  base,
  canWrite,
  canPublish,
  canDelete,
  canAdjustStock,
  lifecycleInMenu = false,
  onChanged,
  onOpen,
  onHistory,
}: ProductActionsOptions) {
  const t = useT();
  const [duplicating, setDuplicating] = useState(false);
  const [changingType, setChangingType] = useState(false);
  const [reverted, setReverted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const lifecycle = useMutation({
    mutationFn: (action: 'activate' | 'archive' | 'unarchive') => {
      const input = { id: product.id };
      if (action === 'activate') return callOperation(client, productActivate, input);
      if (action === 'archive') return callOperation(client, productArchive, input);
      return callOperation(client, productUnarchive, input);
    },
    onSuccess: (next) => {
      onChanged(next);
    },
  });
  const failed = useFailureToast();
  const trash = useMutation({
    mutationFn: () => callOperation(client, productDelete, { id: product.id }),
    onSuccess: () => {
      onOpen(`${base}/products`);
    },
    onError: failed,
  });
  const blockers =
    lifecycle.error instanceof ApiRequestError
      ? (lifecycle.error.body?.errors ?? []).map((item) => item.message).filter(Boolean)
      : [];
  const canActivate = canWrite && canPublish && product.status === 'draft';
  const canUnarchive = canWrite && product.status === 'archived';

  const lifecycleButton = canActivate ? (
    <Button
      type="button"
      disabled={lifecycle.isPending}
      onClick={() => {
        lifecycle.mutate('activate');
      }}
    >
      {t(m.actions.activate)}
    </Button>
  ) : canUnarchive ? (
    <Button
      type="button"
      disabled={lifecycle.isPending}
      onClick={() => {
        lifecycle.mutate('unarchive');
      }}
    >
      {t(m.actions.unarchive)}
    </Button>
  ) : null;

  const menu = (
    // Not modal: an item opens a dialog, which takes the focus over.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" aria-label={t(m.actions.more)} className="w-8 justify-center px-0">
          <MoreHorizontal aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {lifecycleInMenu && canActivate ? (
          <DropdownMenuItem
            onSelect={() => {
              lifecycle.mutate('activate');
            }}
          >
            {t(m.actions.activate)}
          </DropdownMenuItem>
        ) : null}
        {lifecycleInMenu && canUnarchive ? (
          <DropdownMenuItem
            onSelect={() => {
              lifecycle.mutate('unarchive');
            }}
          >
            {t(m.actions.unarchive)}
          </DropdownMenuItem>
        ) : null}
        {canWrite ? (
          <>
            <DropdownMenuItem
              onSelect={() => {
                setDuplicating(true);
              }}
            >
              {t(m.actions.duplicate)}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                setChangingType(true);
              }}
            >
              {t(m.actions.changeType)}
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuItem
          onSelect={() => {
            void navigator.clipboard.writeText(product.id);
          }}
        >
          {t(m.actions.copyId)}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onHistory}>{t(m.actions.history)}</DropdownMenuItem>
        {canWrite && canPublish && product.status !== 'archived' ? (
          <DropdownMenuItem
            onSelect={() => {
              lifecycle.mutate('archive');
            }}
          >
            {t(m.actions.archive)}
          </DropdownMenuItem>
        ) : null}
        {canWrite && canDelete ? (
          <DropdownMenuItem
            destructive
            onSelect={() => {
              setDeleting(true);
            }}
          >
            {t(m.actions.delete)}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const notices = (
    <>
      {lifecycle.isError ? (
        <div role="alert" className="bg-bad-bg text-bad-fg rounded px-3 py-2 text-sm">
          <p className="font-medium">
            {product.status === 'draft'
              ? t(m.actions.cannotActivate)
              : t(m.actions.lifecycleFailed)}
          </p>
          {blockers.length > 0 ? (
            <ul className="list-disc pl-5">
              {blockers.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {reverted ? (
        <p role="status" className="bg-warn-bg text-warn-fg rounded px-3 py-2 text-sm">
          {t(m.changeType.revertedToDraft)}
        </p>
      ) : null}
    </>
  );

  const dialogs = (
    <>
      {duplicating ? (
        <DuplicateDialog
          client={client}
          productId={product.id}
          productName={product.name}
          canAdjustStock={canAdjustStock}
          onClose={() => {
            setDuplicating(false);
          }}
          onDuplicated={(id) => {
            setDuplicating(false);
            onOpen(id === null ? `${base}/products` : `${base}/products/${id}/edit`);
          }}
        />
      ) : null}
      {changingType ? (
        <ChangeTypeDialog
          client={client}
          product={product}
          onClose={() => {
            setChangingType(false);
          }}
          onChanged={(next, revertedToDraft) => {
            setChangingType(false);
            setReverted(revertedToDraft);
            onChanged(next);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t(m.deleteConfirm.title)}
        body={t(m.deleteConfirm.body)}
        confirmLabel={t(m.actions.delete)}
        destructive
        onConfirm={() => {
          trash.mutate();
        }}
      >
        <LayoutUsesNote client={client} ids={[product.id]} />
      </ConfirmDialog>
    </>
  );

  return {
    lifecycleButton,
    menu,
    notices,
    dialogs,
    openChangeType: () => {
      setChangingType(true);
    },
  };
}
