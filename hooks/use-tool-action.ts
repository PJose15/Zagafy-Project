'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

// A task can arrive on an already open page. Consume it just once, retaining
// the chapter and other URL state when the author reloads or goes back.
export function useToolAction(action: string, run: () => void) {
  const pathname = usePathname();
  const params = useSearchParams();
  const latest = useRef(run);
  useLayoutEffect(() => { latest.current = run; });
  useEffect(() => {
    if (params?.get('action') !== action) return;
    const timer = setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.pathname !== pathname || url.searchParams.get('action') !== action) return;
      url.searchParams.delete('action');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      latest.current();
    }, 0);
    return () => clearTimeout(timer);
  }, [action, params, pathname]);
}
