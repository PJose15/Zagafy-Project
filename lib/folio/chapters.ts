import type { Chapter, StoryState } from '@/lib/store';

export function blankChapter(title: string): Chapter {
  return { id: crypto.randomUUID(), title, content: '', summary: '', canonStatus: 'draft' };
}

// The setup wizard is for new books. A stale link must never replace story material.
export function canSetUp(book: StoryState) {
  return !book.chapters.length && !book.synopsis && !book.genre.length && !book.style_profile
    && !book.characters.length && !book.world_bible.length && !book.world_rules.length
    && !book.active_conflicts.length && !book.locations.length && !book.timeline_events.length;
}
