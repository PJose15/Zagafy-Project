'use client';

import { useEffect } from 'react';
import { caretDelta, visiblePage } from '@/lib/folio/viewport';

function textInput(element: Element | null) {
  return element?.matches('input:not([type=checkbox],[type=radio],[type=range],[type=button]),textarea,[contenteditable=true]');
}

export function followDraft(center = false) {
  const view = window.visualViewport;
  if (view && Math.abs(view.scale - 1) > .02) return;
  const root = document.getElementById('draft-text');
  const selection = window.getSelection();
  if (!root || root !== document.activeElement || !selection?.isCollapsed ||
    !selection.rangeCount || !root.contains(selection.focusNode)) return;

  const rect = selection.getRangeAt(0).getBoundingClientRect();
  const node = selection.focusNode;
  const paragraph = (node instanceof Element ? node : node?.parentElement)?.closest('p');
  const line = rect.height ? rect : paragraph?.getBoundingClientRect();
  if (!line) return;
  let top = view?.offsetTop ?? 0;
  let bottom = top + (view?.height ?? window.innerHeight);
  for (const selector of ['.draft-bar', '.format-strip', '.folio-bottom']) {
    const bounds = document.querySelector(selector)?.getBoundingClientRect();
    if (!bounds?.height || bounds.width < 100) continue;
    if (bounds.top <= top + 2) top = Math.max(top, bounds.bottom);
    else if (bounds.bottom >= bottom - 2) bottom = Math.min(bottom, bounds.top);
  }
  const delta = caretDelta(line, top, bottom, center);
  if (Math.abs(delta) > (center ? 8 : 1)) window.scrollBy({ top: delta, behavior: 'instant' });
}

// The visual viewport can move as well as shrink, especially in iOS Safari.
// Write geometry to CSS without re-rendering the manuscript on every scroll.
export function VisiblePage() {
  useEffect(() => {
    const body = document.body;
    const view = window.visualViewport;
    const touch = window.matchMedia('(max-width: 1100px), (pointer: coarse)');
    let resting = 0;
    let width = window.innerWidth;
    let frame = 0;
    let composing = false;
    let reveal = false;
    function measure() {
      frame = 0;
      const active = document.activeElement;
      const editing = !!textInput(active);
      const height = view?.height ?? window.innerHeight;
      const scale = view?.scale ?? 1;
      if (width !== window.innerWidth) {
        width = window.innerWidth;
        resting = 0;
      }
      if (!editing && Math.abs(scale - 1) < .02) resting = Math.max(resting, height);
      const page = visiblePage({ layout: window.innerHeight, top: view?.offsetTop ?? 0, height, scale,
        restingHeight: resting, editing });
      const resized = body.style.getPropertyValue('--visible-height') !== page.height + 'px' ||
        body.hasAttribute('data-keyboard') !== page.keyboard;
      body.style.setProperty('--visible-top', page.top + 'px');
      body.style.setProperty('--visible-height', page.height + 'px');
      body.style.setProperty('--covered-bottom', page.bottom + 'px');
      body.toggleAttribute('data-keyboard', page.keyboard);
      if (reveal && !page.zoomed && !composing && touch.matches && active) {
        // A newly shortened sheet can still clamp scrollBy to its previous
        // scroll range. Let the resize settle before revealing the focused field.
        if (resized && editing && active.closest('.ref-scroll,dialog[open]')) {
          schedule();
          return;
        }
        if (active.id === 'draft-text') {
          followDraft(!!active.closest('[data-center=true]'));
        } else if (editing && !active.matches('.flow-text')) {
          // Keep an input inside its own sheet or form. Never reset the
          // manuscript's scroll position when a note receives focus.
          const scroller = active.closest('.ref-scroll,dialog[open],.touch-chapters');
          const rect = active.getBoundingClientRect();
          const box = scroller?.getBoundingClientRect();
          const start = Math.max(page.top, box?.top ?? 0);
          const end = Math.min(page.top + page.height, box?.bottom ?? Infinity);
          const delta = caretDelta(rect, start, end, false);
          if (delta && rect.height < end - start) (scroller ?? window).scrollBy({ top: delta, behavior: 'instant' });
        }
      }
      reveal = false;
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(measure); }
    function resize() { reveal = true; schedule(); }
    function type(event: Event) {
      if (event.target instanceof HTMLElement && event.target.id === 'draft-text' && touch.matches) resize();
    }
    function arrow(event: KeyboardEvent) {
      if (/^(Arrow|Page|Home|End)/.test(event.key)) type(event);
    }
    const begin = () => { composing = true; };
    const end = () => { composing = false; resize(); };
    resize();
    // Scrolling to read an earlier passage is never a request to follow the caret.
    view?.addEventListener('scroll', schedule);
    view?.addEventListener('resize', resize);
    window.addEventListener('resize', resize);
    document.addEventListener('focusin', resize);
    document.addEventListener('focusout', schedule);
    document.addEventListener('input', type);
    document.addEventListener('keyup', arrow);
    document.addEventListener('compositionstart', begin);
    document.addEventListener('compositionend', end);
    return () => {
      cancelAnimationFrame(frame);
      view?.removeEventListener('scroll', schedule);
      view?.removeEventListener('resize', resize);
      window.removeEventListener('resize', resize);
      document.removeEventListener('focusin', resize);
      document.removeEventListener('focusout', schedule);
      document.removeEventListener('input', type);
      document.removeEventListener('keyup', arrow);
      document.removeEventListener('compositionstart', begin);
      document.removeEventListener('compositionend', end);
      body.removeAttribute('data-keyboard');
      for (const name of ['--visible-top', '--visible-height', '--covered-bottom']) body.style.removeProperty(name);
    };
  }, []);
  return null;
}
