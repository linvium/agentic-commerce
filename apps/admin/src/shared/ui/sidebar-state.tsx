import { PanelLeft } from 'lucide-react';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useMediumOrLess, useNarrow } from '../hooks/use-viewport';
import { useT } from '../i18n';
import { Button } from './button';
import { uiMessages } from './messages';

type SidebarState = {
  collapsed: boolean;
  toggle: () => void;
  /** What a page asks for while it is open; null hands the choice back. */
  override: (collapsed: boolean | null) => void;
};

const SidebarContext = createContext<SidebarState>({
  collapsed: false,
  toggle: () => undefined,
  override: () => undefined,
});

/**
 * Whether the sidebar is the full 240 px column or the 56 px icon rail. Page headers carry the
 * toggle. Below 1280 px it starts as the rail; below 1024 px it is a drawer, always with its labels.
 */
export function SidebarProvider({ children }: { children: ReactNode }) {
  const narrow = useNarrow();
  const medium = useMediumOrLess();
  const [choice, setChoice] = useState<boolean | null>(null);
  const [page, setPage] = useState<boolean | null>(null);
  const chosen = choice ?? medium;
  return (
    <SidebarContext.Provider
      value={{
        collapsed: !narrow && (page ?? chosen),
        // While a page decides, the button changes its choice; what was chosen before stays.
        toggle: () => {
          if (page === null) setChoice(!chosen);
          else setPage(!page);
        },
        override: setPage,
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

/** Draws what is inside as in the icon rail: the tools in the top bar of a phone. */
export function IconsOnly({ children }: { children: ReactNode }) {
  const sidebar = useSidebar();
  return (
    <SidebarContext.Provider value={{ ...sidebar, collapsed: true }}>
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar(): SidebarState {
  return useContext(SidebarContext);
}

/** The icon rail while the calling page is open (an editor that needs the width). */
export function useCollapsedSidebar(): void {
  const { override } = useSidebar();
  useEffect(() => {
    override(true);
    return () => {
      override(null);
    };
  }, [override]);
}

/** The sidebar toggle at the start of every page header (row 1 of the design); a drawer has its own. */
export function SidebarToggle() {
  const t = useT();
  const { collapsed, toggle } = useSidebar();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-muted-fg -ml-1.5 max-lg:hidden"
      aria-label={t(uiMessages.toggleSidebar)}
      aria-pressed={collapsed}
      onClick={toggle}
    >
      <PanelLeft aria-hidden="true" className="size-4" />
    </Button>
  );
}
