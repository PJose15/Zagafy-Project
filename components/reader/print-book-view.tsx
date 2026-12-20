'use client';

import { useState, useMemo, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { paginateTextWithOffsets, estimateReadingTime } from '@/lib/reader-utils';
import { ParchmentCard } from '@/components/antiquarian';
import { ProseAnnotations } from './prose-annotations';
import type { ProseIssue } from '@/lib/prose-analysis';

interface PrintBookViewProps {
  title: string;
  content: string;
  issues: ProseIssue[];
}

export function PrintBookView({ title, content, issues }: PrintBookViewProps) {
  const t = useTranslations('readerView');
  const pages = useMemo(() => paginateTextWithOffsets(content), [content]);
  const [requestedPage, setPage] = useState(0);
  const currentPage = Math.max(0, Math.min(requestedPage, pages.length - 1));
  const paper = useRef<HTMLDivElement>(null);
  function turnPage(delta: number) {
    setPage(currentPage + delta);
    paper.current?.scrollIntoView({ block: 'start' });
  }
  const readingTime = useMemo(() => estimateReadingTime(content), [content]);

  const page = pages[currentPage];
  const pageText = page?.text ?? '';

  // Prose issues carry indices relative to the WHOLE chapter, but this view
  // renders one page at a time. Keep only the issues overlapping the current
  // page and re-base their indices to page-local coordinates so ProseAnnotations
  // underlines the correct words (previously they were mis-placed on every page
  // after the first).
  const pageIssues = useMemo(() => {
    if (!page) return [];
    const pageEnd = page.start + pageText.length;
    return issues
      .filter(i => i.startIndex < pageEnd && i.endIndex > page.start)
      .map(i => ({
        ...i,
        startIndex: i.startIndex - page.start,
        endIndex: i.endIndex - page.start,
      }));
  }, [issues, page, pageText]);
  const readTimeLabel = readingTime.minutes < 60
    ? t('readTimeMin', { minutes: readingTime.minutes })
    : t('readTimeHourMin', { hours: Math.floor(readingTime.minutes / 60), minutes: readingTime.minutes % 60 });

  if (!content.trim()) {
    return <div className="text-center py-16 text-sepia-600">{t('empty')}</div>;
  }

  return (
    <div className="flex flex-col items-center py-8 px-4" data-testid="print-book-view">
      {/* Book page */}
      <ParchmentCard ref={paper} padding="none" className="reader-paper w-full max-w-[6in] texture-parchment relative overflow-hidden print:shadow-none print:border-none">
        {/* Wax-red ribbon in the margin — tracks how deep into the chapter
            the reader is; the bound book earns a ribbon (Kindle keeps its
            brass line). Decorative: progress is already announced by the
            page-of-total label below. */}
        <div
          aria-hidden="true"
          className="ribbon-bookmark absolute top-0 left-2 sm:left-6 w-1.5 sm:w-2 pointer-events-none print:hidden"
          style={{ height: `${Math.max(12, ((currentPage + 1) / pages.length) * 88)}%` }}
        />
        <h2 className="text-2xl font-serif text-sepia-900 mb-8 text-center">
          {title}
        </h2>
        <div
          // The chapter's opening page gets an illuminated drop cap
          className={`font-serif text-lg text-sepia-900 leading-[1.65] whitespace-pre-wrap book-prose ${currentPage === 0 ? 'drop-cap ink-soak' : ''}`}
        >
          {pageIssues.length > 0 ? (
            <ProseAnnotations text={pageText} issues={pageIssues} />
          ) : (
            pageText
          )}
        </div>
        {/* Page number */}
        <div className="absolute bottom-6 left-0 right-0 text-center text-xs text-sepia-600">
          {currentPage + 1}
        </div>
      </ParchmentCard>

      {/* Controls */}
      <div className="flex items-center gap-4 mt-4">
        <button
          onClick={() => turnPage(-1)}
          disabled={currentPage === 0}
          className={`p-3 rounded ${currentPage === 0 ? 'text-sepia-500 opacity-60 cursor-not-allowed' : 'text-sepia-600 hover:text-sepia-800'}`}
          aria-label={t('prevPageAria')}
        >
          <ChevronLeft size={20} />
        </button>
        <span aria-live="polite" className="text-center text-sm text-sepia-600">
          {t('pageOf', { current: currentPage + 1, total: pages.length, readTime: readTimeLabel })}
        </span>
        <button
          onClick={() => turnPage(1)}
          disabled={currentPage >= pages.length - 1}
          className={`p-3 rounded ${currentPage >= pages.length - 1 ? 'text-sepia-500 opacity-60 cursor-not-allowed' : 'text-sepia-600 hover:text-sepia-800'}`}
          aria-label={t('nextPageAria')}
        >
          <ChevronRight size={20} />
        </button>
      </div>
    </div>
  );
}
