'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { navItems, pageLabel } from '@/components/antiquarian/parchment-sidebar';

/**
 * P1 — per-route document titles: every browser tab used to read just
 * "Zagafy", making history and tab strips useless. Maps the pathname to its
 * sidebar label ("Manuscript · Zagafy").
 */
export function RouteTitle() {
  const pathname = usePathname();
  const t = useTranslations('nav');

  const f = useTranslations('folio');
  useEffect(() => {
    let key: string | undefined;
    if (pathname === '/') {
      key = 'dashboard';
    } else if (pathname.startsWith('/settings')) {
      key = 'settings';
    } else {
      key = navItems.find(n => n.href !== '/' && (pathname === n.href || pathname.startsWith(n.href + '/')))?.key;
    }
    const label = pathname === '/genesis' ? f('setup') : key && pageLabel(key, t, f);
    document.title = label ? `${label} · Zagafy` : 'Zagafy';

    // G3: keep a small most-recently-visited ledger for the Card Catalog.
    if (key && key !== 'settings') {
      try {
        const raw = localStorage.getItem('zagafy_recent_rooms');
        const list: string[] = raw ? JSON.parse(raw) : [];
        const next = [key, ...list.filter(k => k !== key)].slice(0, 5);
        localStorage.setItem('zagafy_recent_rooms', JSON.stringify(next));
      } catch {
        /* the catalog simply shows no recents */
      }
    }
  }, [pathname, t, f]);

  return null;
}
