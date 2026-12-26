import { useSyncExternalStore } from 'react';

/** The breakpoints of F25 §12.20, the same as Tailwind's `md` and `lg`. */
const PHONE = '(max-width: 767px)';
const NARROW = '(max-width: 1023px)';
const MEDIUM = '(max-width: 1279px)';
const TOUCH = '(pointer: coarse)';

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => {
        list.removeEventListener('change', onChange);
      };
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Lists are cards. Use classes (`max-md:`) where only the styling changes. */
export const usePhone = (): boolean => useMedia(PHONE);

/** The navigation is a drawer behind a menu button. */
export const useNarrow = (): boolean => useMedia(NARROW);

/** The sidebar starts as the icon rail. */
export const useMediumOrLess = (): boolean => useMedia(MEDIUM);

/** The device is worked with fingers: a phone or a tablet. */
export const useTouch = (): boolean => useMedia(TOUCH);
