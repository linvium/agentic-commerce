import * as Dialog from '@radix-ui/react-dialog';
import { useLocation } from '@tanstack/react-router';
import { Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNarrow } from '../../shared/hooks/use-viewport';
import { useT } from '../../shared/i18n';
import { Button, IconsOnly, cn, useSidebar } from '../../shared/ui';
import { shellMessages } from '../messages';

type SidebarFrameProps = {
  /** Where the user is, in the top bar of a phone: the store and its environment. */
  place: ReactNode;
  /** The switcher block at the top. */
  top: ReactNode;
  /** Notifications and the ⌘K search entry under it. */
  tools?: ReactNode;
  /** The navigation. */
  children: ReactNode;
  /** The user, at the bottom. */
  bottom?: ReactNode;
};

/**
 * The near-black sidebar of the design (`.sb-dark`, README §2): 240 px, or the 56 px icon rail.
 * It redefines the surface variables locally, so everything inside reads as dark whatever the theme.
 * Below 1024 px it is a drawer behind the menu button of a top bar (F25 §12.20).
 */
export function SidebarFrame(props: SidebarFrameProps) {
  const { collapsed } = useSidebar();
  const narrow = useNarrow();
  if (narrow) return <SidebarDrawer {...props} />;
  const { top, tools, children, bottom } = props;
  return (
    <aside
      data-collapsed={collapsed ? 'true' : undefined}
      className={cn(
        'sb-dark bg-panel text-fg border-border flex h-full shrink-0 flex-col border-r',
        collapsed ? 'w-14' : 'w-60',
      )}
    >
      <div className="flex flex-col gap-1 p-2 pt-3">{top}</div>
      {tools ? <div className="flex flex-col gap-1 px-2 pb-3">{tools}</div> : null}
      {children}
      {bottom ? <div className="border-border border-t p-2">{bottom}</div> : null}
    </aside>
  );
}

function SidebarDrawer({ place, top, tools, children, bottom }: SidebarFrameProps) {
  const t = useT();
  const { pathname } = useLocation();
  // The drawer belongs to the page it was opened on, so going to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  return (
    <div className="sb-dark bg-panel text-fg border-border flex h-12 shrink-0 items-center gap-2 border-b px-2">
      <Dialog.Root
        open={openOn === pathname}
        onOpenChange={(open) => {
          setOpenOn(open ? pathname : null);
        }}
      >
        <Dialog.Trigger asChild>
          <Button variant="ghost" size="icon" aria-label={t(shellMessages.openMenu)}>
            <Menu aria-hidden="true" className="size-5" />
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="ui-overlay fixed inset-0 z-40 bg-black/40" />
          <Dialog.Content
            aria-describedby={undefined}
            className="ui-drawer sb-dark bg-panel text-fg border-border fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r"
            onClick={(event) => {
              // A link to the page that is already open leads nowhere else.
              if (event.target instanceof Element && event.target.closest('a')) setOpenOn(null);
            }}
          >
            <Dialog.Title className="sr-only">{t(shellMessages.menu)}</Dialog.Title>
            <div className="flex flex-col gap-1 p-2 pt-3">{top}</div>
            {children}
            {bottom ? <div className="border-border border-t p-2">{bottom}</div> : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">{place}</div>
      {tools ? <IconsOnly>{tools}</IconsOnly> : null}
    </div>
  );
}

/** A sidebar label that gives way to the icon in the rail but stays readable to screen readers. */
export function SidebarLabel({ children }: { children: ReactNode }) {
  const { collapsed } = useSidebar();
  return <span className={cn('flex-1 truncate', collapsed && 'sr-only')}>{children}</span>;
}
