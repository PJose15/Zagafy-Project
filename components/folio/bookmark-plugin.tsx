'use client';

import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getNearestNodeFromDOMNode, $getRoot, $getSelection, $isElementNode, $isTextNode, $isRangeSelection, type LexicalNode } from 'lexical';
import { bookmarks, remember, type Bookmark } from '@/lib/folio/bookmark';

export function BookmarkPlugin({ project, chapter }: { project: string; chapter: string }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    remember(chapter, project);
    let mark = bookmarks(project).find(b => b.id === chapter);
    // Restore once, including an empty paragraph. A deleted or restructured
    // passage falls back to the chapter end without touching the document.
    let paused = false;
    const resume = () => editor.update(() => {
      paused = false;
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

    resume();
    let position: Bookmark | undefined;
    let timeout: ReturnType<typeof setTimeout>;
    function flush() {
      clearTimeout(timeout);
      if (position) remember(chapter, project, position);
      position = undefined;
    }
    function capture(node: LexicalNode, offset: number) {
      const path: number[] = [];
      while (node.getParent()) {
        path.unshift(node.getIndexWithinParent());
        node = node.getParentOrThrow();
      }
      position = { id: chapter, path, offset };
      mark = position;
      clearTimeout(timeout);
      timeout = setTimeout(flush, 180);
    }
    // Browsers can coalesce selection changes in the same frame as a
    // formatting command. Check the actual caret before focus leaves the
    // editor so the next mode doesn't resume at the previous style boundary.
    const root = editor.getRootElement();
    function captureCaret() {
      if (paused) return;
      const selection = window.getSelection();
      const text = selection?.focusNode;
      if (!selection || !text || !root?.contains(text)) return;
      editor.read(() => {
        const node = $getNearestNodeFromDOMNode(text);
        if ($isTextNode(node) && text.nodeType === Node.TEXT_NODE && node.getTextContent() === text.textContent) {
          capture(node, selection.focusOffset);
          return;
        }
        const range = $getSelection();
        if ($isRangeSelection(range)) capture(range.focus.getNode(), range.focus.offset);
      });
    }
    // WebKit can reset a contenteditable selection to zero while returning
    // focus from a native dialog. Preserve the writer's last real selection.
    function pause() {
      captureCaret();
      flush();
      paused = true;
    }
    root?.addEventListener('zagafy:pause', pause);
    root?.addEventListener('zagafy:resume', resume);
    root?.addEventListener('blur', captureCaret, true);
    document.addEventListener('selectionchange', captureCaret);
    window.addEventListener('pagehide', flush);
    return () => {
      root?.removeEventListener('zagafy:pause', pause);
      root?.removeEventListener('zagafy:resume', resume);
      root?.removeEventListener('blur', captureCaret, true);
      document.removeEventListener('selectionchange', captureCaret);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [editor, chapter, project]);
  return null;
}
