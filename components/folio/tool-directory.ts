'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { ArchiveRestore, BookOpen, Download, Feather, History, Library, Maximize2, Moon, NotebookPen, Replace, Target, Timer, Type } from 'lucide-react';
import { canSetUp } from '@/lib/folio/chapters';
import { useStory } from '@/lib/store';
import { normalize } from '@/lib/folio/story-index';

// Use the same vocabulary in the catalog and the full tools directory.
// Punctuation and accents are optional. Keep multi-word searches together.
export const searchText = (text: string) => normalize(text.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' '));

export function useToolDirectory() {
  const { state } = useStory();
  const empty = state.chapters.length === 0;
  const fresh = canSetUp(state);
  const folio = useTranslations('folio');
  const catalog = useTranslations('catalog');
  const t = useTranslations('directory');
  return useMemo(() => {
    const tasks = [
      { key: 'new-chapter', label: catalog('actionNewChapter'), href: '/manuscript?action=new-chapter', icon: Feather },
      { key: 'find-replace', label: catalog('actionFindReplace'), href: '/manuscript?action=find-replace', icon: Replace },
      { key: 'sprint', label: catalog('actionSprint'), href: '/sprints', icon: Timer },
      { key: 'export', label: catalog('actionExport'), href: '/publishing?action=review', icon: Download },
      { key: 'backup', label: catalog('actionBackup'), href: '/settings#backup-file', icon: Library },
      { key: 'restore', label: t('restore'), href: '/settings#restore-file', icon: ArchiveRestore },
      { key: 'offline', label: t('offline'), href: '/versions?action=offline', icon: History },
      { key: 'type', label: t('type'), href: '/write?action=type', icon: Type },
      { key: 'focus', label: t('focus'), href: '/write?action=focus', icon: Maximize2 },
      { key: 'goals', label: t('goals'), href: '/writing-map#goals', icon: Target },
      { key: 'appearance', label: t('appearance'), href: '/settings#workspace', icon: Moon },
      { key: 'help', label: t('help'), href: '/tools?tour=1', icon: BookOpen },
      ...(fresh ? [{ key: 'setup', label: folio('setup'), href: '/genesis', icon: NotebookPen }] : []),
      ...(empty ? [{ key: 'blank', label: folio('blank'), href: '/?welcome=1', icon: Feather }] : []),
    ].map(item => ({
      ...item,
      terms: searchText(item.label + ' ' + t('terms.' + item.key)),
    }));
    function pageMatches(key: string, query: string, ...labels: string[]) {
      const extra = t.has('pages.' + key) ? t('pages.' + key) : '';
      return !query || [...labels, extra].some(label => searchText(label).includes(query));
    }
    const featured = empty
      ? ['blank', 'setup', 'appearance', 'goals', 'restore', 'type']
      : ['type', 'focus', 'find-replace', 'export', 'backup', 'offline'];
    return { tasks, pageMatches, featured };
  }, [t, catalog, folio, empty, fresh]);
}
