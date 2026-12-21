'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Feather, Search, BookMarked, MenuIcon, Network, MapPin, Landmark,
  BookOpen,
  LayoutDashboard,
  Users,
  Clock,
  Swords,
  MessageSquareText,
  Settings,
  Lock,
  UploadCloud,
  Zap,
  Map,
  BookOpenCheck,
  BrainCircuit,
  Timer,
  MessageCircle,
  History,
  LayoutGrid,
  Send,
  Library,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useStory } from '@/lib/store';
import { useGamification } from '@/hooks/use-gamification';
import { useWorkspace } from '@/components/folio/preferences';
import { StreakBadge } from '@/components/gamification/streak-badge';
import { XPBar } from '@/components/gamification/xp-bar';
import { ProjectSwitcher } from '@/components/projects/project-switcher';
import { ProfileBadge } from '@/components/profile/profile-badge';
import { useProfile } from '@/hooks/use-profile';
import { recentChapters, writeUrl } from '@/lib/folio/bookmark';

export const navItems = [
  { key: 'dashboard', href: '/', icon: LayoutDashboard },
  { key: 'projects', href: '/projects', icon: Library },
  { key: 'write', href: '/write', icon: Feather },
  { key: 'tools', href: '/tools', icon: LayoutGrid },
  { key: 'manuscript', href: '/manuscript', icon: BookOpen },
  { key: 'outline', href: '/outline', icon: LayoutGrid },
  { key: 'flow', href: '/flow', icon: Zap },
  { key: 'storyIndex', href: '/story', icon: BookMarked },
  { key: 'bible', href: '/bible', icon: BookOpen },
  { key: 'characters', href: '/characters', icon: Users },
  { key: 'characterChat', href: '/character-chat', icon: MessageCircle },
  { key: 'timeline', href: '/timeline', icon: Clock },
  { key: 'conflicts', href: '/conflicts', icon: Swords },
  { key: 'canon', href: '/canon', icon: Lock },
  { key: 'assistant', href: '/assistant', icon: MessageSquareText },
  { key: 'import', href: '/import', icon: UploadCloud },
  { key: 'writingMap', href: '/writing-map', icon: Map },
  { key: 'reader', href: '/reader', icon: BookOpenCheck },
  { key: 'storyBrain', href: '/story-brain', icon: BrainCircuit },
  { key: 'sprints', href: '/sprints', icon: Timer },
  { key: 'versions', href: '/versions', icon: History },
  { key: 'publishing', href: '/publishing', icon: Send },
] as const;

export function pageLabel(key: string, nav: (key: string) => string, folio: (key: string) => string) {
  if (key === 'write') return nav('manuscript');
  if (key === 'manuscript') return folio('manage');
  return nav(key);
}

export const searchablePages = [
  ...navItems,
  { key: 'relationships', href: '/story?section=relationship', icon: Network },
  { key: 'places', href: '/story?section=place', icon: MapPin },
  { key: 'worldRules', href: '/story?section=rule', icon: Landmark },
  { key: 'settings', href: '/settings', icon: Settings },
];

export function ParchmentSidebar() {
  const pathname = usePathname();
  const t = useTranslations('nav');
  const f = useTranslations('folio');
  const { state } = useStory();
  const search = useSearchParams();
  const touch = useTranslations('touch');
  const writing = pathname === '/write' && state.chapters.length > 0;
  const requested = search.get('chapter');
  const chapter = writing ? (state.chapters.find(ch => ch.id === requested) ?? recentChapters(state.chapters)[0]).id : null;
  const { achievements } = useWorkspace();
  const { gamification, xpProgress, streak } = useGamification();

  // M19: catch the level crossing without an effect (adjust-state-during-
  // render, same pattern as XPBar). A positive burstId keys the gold-leaf
  // rays + numeral stamp; it never fires on plain mount.
  const level = gamification.xp.level;
  const [prevLevel, setPrevLevel] = useState(level);
  const [burstId, setBurstId] = useState(0);
  if (level !== prevLevel) {
    setPrevLevel(level);
    if (level > prevLevel) {
      setBurstId(burstId + 1);
    }
  }
  // G5: let the shell stage the full ceremony as well. Dispatching during
  // render can fire mid-render of subscribers — do it in an effect keyed on
  // the level crossing (ref guards against re-dispatch when only `level`
  // changes, e.g. a level DOWN after an XP reset).
  const dispatchedBurstRef = useRef(0);
  useEffect(() => {
    if (burstId === 0 || dispatchedBurstRef.current === burstId) return;
    dispatchedBurstRef.current = burstId;
    window.dispatchEvent(new CustomEvent('zagafy:level-up', { detail: { level } }));
  }, [burstId, level]);

  function links(keys: string[]) {
    return keys.map(key => {
      const item = navItems.find(n => n.key === key);
      if (!item) return null;
      return (
        <Link key={key} href={item.href} aria-current={pathname === item.href ? 'page' : undefined}>
          <item.icon size={17} />{pageLabel(item.key, t, f)}
        </Link>
      );
    });
  }

  return (
    <>
      <aside className="folio-side print:hidden">
        <Link href="/" className="wordmark">Zagafy</Link>
        <ProjectSwitcher />
        <nav aria-label={f('workspace')}>
          {writing && <>
            <h2>{f('chapters')}</h2>
            <div className="chapter-index">
              {state.chapters.map((ch, i) =>
                <Link key={ch.id} href={writeUrl(ch.id)} aria-current={ch.id === chapter ? 'page' : undefined}>
                  <small>{i + 1}</small><span>{ch.title}</span>
                </Link>
              )}
            </div>
            {links(['outline', 'manuscript'])}
            <h2>{f('workspace')}</h2>
          </>}
          {links(['dashboard', 'projects'])}
          {!writing && <>
            <h2>{f('writing')}</h2>
            {links(['write', 'manuscript', 'outline', 'flow'])}
            <h2>{f('bookTools')}</h2>
            <details>
              <summary><BookMarked size={17} />{f('story')}</summary>
              {links(['storyIndex', 'bible', 'characters', 'timeline', 'conflicts', 'canon'])}
            </details>
            <details>
              <summary><BookOpenCheck size={17} />{f('review')}</summary>
              {links(['storyBrain', 'reader', 'versions', 'publishing'])}
            </details>
          </>}
          {writing && <button onMouseDown={e => e.preventDefault()} onClick={toggleReference}><BookMarked size={17}/>{f('reference')}</button>}
          {links(['tools'])}
        </nav>
        <div className="side-foot">
          {achievements && <div className="side-progress">
            <StreakBadge compact streak={streak.currentStreak} />
            <XPBar compact level={level} {...xpProgress} />
          </div>}
          <ProfileBadge />
          <Link href="/settings" aria-label={t('settings')}><Settings size={17} /></Link>
        </div>
      </aside>
      <nav className="folio-bottom print:hidden" aria-label={f('workspace')}>
        <Link href="/" aria-current={pathname === '/' ? 'page' : undefined}><LayoutDashboard />{f('shortDesk')}</Link>
        <Link href="/write" aria-current={pathname === '/write' ? 'page' : undefined}
          onClick={e => {
            if (writing && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              document.getElementById('draft-text')?.dispatchEvent(new Event('zagafy:resume'));
            }
          }}><Feather />{f('write')}</Link>
        {writing ? <button onMouseDown={e => e.preventDefault()} onClick={toggleReference}>
          <BookMarked />{touch('story')}</button> :
          <Link href="/story" aria-current={pathname === '/story' ? 'page' : undefined}><BookMarked />{touch('story')}</Link>}
        <Link href="/projects" aria-current={pathname === '/projects' ? 'page' : undefined}><Library />{touch('library')}</Link>
        <Link href="/tools" aria-current={pathname === '/tools' ? 'page' : undefined}><MenuIcon />{touch('tools')}</Link>
      </nav>
    </>
  );
}

function toggleReference() {
  window.dispatchEvent(new Event('zagafy:reference'));
}

const BetaFeedback = dynamic(() => import('@/components/folio/beta-feedback').then(m => m.BetaFeedback), { ssr: false });

export function WorkspaceHeader() {
  const { state } = useStory();
  const pathname = usePathname();
  const t = useTranslations('nav');
  const f = useTranslations('folio');
  const { profile } = useProfile();
  const page = navItems.find(n => n.href === pathname);
  const breadcrumb = page && (page.key === 'manuscript' && !state.chapters.length
    ? t('manuscript') : pageLabel(page.key, t, f));
  return (
    <header className="workspace-header print:hidden">
      <Link href="/projects" title={f('library')}><BookOpen size={18}/><span>{state.title || f('newBook')}</span></Link>
      {breadcrumb && <span className="breadcrumb"> /　{breadcrumb}</span>}
      <button aria-label={f('search')} onClick={() => window.dispatchEvent(new Event('zagafy:open-catalog'))}>
        <Search size={18}/><span>{f('search')} <kbd>⌘ K</kbd></span>
      </button>
      <BetaFeedback />
      <Link href="/tools" aria-label={t('tools')} title={t('tools')}><LayoutGrid size={18}/></Link>
      <Link href="/settings" aria-label={t('settings')} className="mobile-profile">{profile.displayName.slice(0,1)}</Link>
    </header>
  );
}
