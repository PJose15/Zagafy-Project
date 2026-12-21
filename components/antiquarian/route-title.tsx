'use client';

import { workspaceLocal } from '@/lib/storage/workspace-storage';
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
    const title = label ? `${label} · Zagafy` : 'Zagafy';
    document.title = title;
    // Next can stream the root metadata after the local workspace hydrates.
    // Repair only the generic fallback, leaving other page titles alone.
    // Streamed titles may be direct children of body. Observe the title
    // itself and its replacement, never the manuscript's subtree.
    let node = document.querySelector('title');
    const observer = new MutationObserver(() => {
      const current = document.querySelector('title');
      if (current && current !== node) {
        node = current;
        observer.observe(current, { subtree: true, childList: true, characterData: true });
      }
      if (location.pathname === pathname && title !== 'Zagafy' &&
          (!document.title || document.title === 'Zagafy')) {
        document.title = title;
      }
    });
    if (node) observer.observe(node, { subtree: true, childList: true, characterData: true });
    observer.observe(document.head, { childList: true });
    observer.observe(document.body, { childList: true });

    // G3: keep a small most-recently-visited ledger for the Card Catalog.
    if (key && key !== 'settings') {
      try {
        const raw = workspaceLocal.getItem('zagafy_recent_rooms');
        const saved: unknown = raw ? JSON.parse(raw) : [];
        const list = Array.isArray(saved) ? saved.filter(item => typeof item === 'string') : [];
        const next = [key, ...list.filter(k => k !== key)].slice(0, 5);
        workspaceLocal.setItem('zagafy_recent_rooms', JSON.stringify(next));
      } catch {
        /* the catalog simply shows no recents */
      }
    }
    return () => observer.disconnect();
  }, [pathname, t, f]);

  return null;
}
