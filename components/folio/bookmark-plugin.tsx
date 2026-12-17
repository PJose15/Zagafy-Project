'use client';

import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getRoot, $getSelection, $isElementNode, $isTextNode, $isRangeSelection, type LexicalNode } from 'lexical';
import { bookmarks, remember, type Bookmark } from '@/lib/folio/bookmark';

export function BookmarkPlugin({ project, chapter }: { project: string; chapter: string }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    remember(chapter, project);
    const mark = bookmarks(project).find(b => b.id === chapter);
    // Restore once, including an empty paragraph. A deleted or restructured
    // passage falls back to the chapter end without touching the document.
    editor.update(() => {
      let node: LexicalNode | null = $getRoot();
      for (const index of mark?.path ?? []) {
        node = $isElementNode(node) ? node.getChildAtIndex(index) : null;
      }
      if (mark?.path?.length && ($isTextNode(node) || $isElementNode(node))) {
        const length = $isTextNode(node) ? node.getTextContentSize() : node.getChildrenSize();
        const offset = Math.min(length, Math.max(0, mark.offset ?? 0));
        node.select(offset, offset);
      } else {
        $getRoot().selectEnd();
      }
    });

    let position: Bookmark | undefined;
    let timeout: ReturnType<typeof setTimeout>;
    function flush() {
      clearTimeout(timeout);
      if (position) remember(chapter, project, position);
      position = undefined;
    }
    const unregister = editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        const path: number[] = [];
        let node = selection.focus.getNode();
        while (node.getParent()) {
          path.unshift(node.getIndexWithinParent());
          node = node.getParentOrThrow();
        }
        position = { id: chapter, path, offset: selection.focus.offset };
        clearTimeout(timeout);
        timeout = setTimeout(flush, 180);
      });
    });
    window.addEventListener('pagehide', flush);
    return () => {
      unregister();
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [editor, chapter, project]);
  return null;
}
