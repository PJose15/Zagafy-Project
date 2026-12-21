'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useStory, type StoryState } from '@/lib/store';

// Explicit Save must wait for the device write. A normal debounced update can
// still be pending when the editor disappears and the author reloads the page.
export function useRecordSave() {
  const { restoreBook } = useStory();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const clearError = () => setSaveError('');
  const t = useTranslations('practice');

  async function commit(next: StoryState, beforeWrite?: () => Promise<void>) {
    if (saving) return false;
    setSaving(true);
    clearError();
    try {
      if (beforeWrite) await beforeWrite();
      await restoreBook(next);
      return true;
    } catch {
      setSaveError(t('saveError'));
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { saving, commit, saveError, clearError };
}
