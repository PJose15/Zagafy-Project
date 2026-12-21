/**
 * MP-04 — PDF builder (Shunn Modern Manuscript Format) via @react-pdf/renderer.
 *
 * Mirrors the DOCX builder: 12pt Times, double-spaced, 1" margins, optional
 * title page, running "Surname / TITLE / page" header, chapters starting
 * one-third down a fresh page, half-inch first-line indents, centered "#"
 * scene breaks.
 */

import React from 'react';
import path from 'node:path';
import { listed, measures, paragraphStyle, sectionsFor, type Edition } from './edition';
import {
  Document, Font, Link, Svg, Path,
  Page,
  Text,
  View,
  StyleSheet,
  renderToBuffer,
} from '@react-pdf/renderer';
import type { ManuscriptModel, ExportChapter, ExportParagraph, ExportRun } from './manuscript-model';
import { roundWordCount } from './manuscript-model';

const PT_PER_INCH = 72;
const SCENE_BREAK_GLYPH = '#';

const styles = StyleSheet.create({
  page: {
    paddingTop: PT_PER_INCH,
    paddingBottom: PT_PER_INCH,
    paddingHorizontal: PT_PER_INCH,
    fontFamily: 'Times-Roman',
    fontSize: 12,
    lineHeight: 2,
  },
  header: {
    position: 'absolute',
    top: PT_PER_INCH / 2,
    right: PT_PER_INCH,
    fontSize: 12,
    textAlign: 'right',
  },
  paragraph: { textIndent: PT_PER_INCH / 2 },
  paragraphFirst: { textIndent: 0 },
  sceneBreak: { textAlign: 'center', marginVertical: 6 },
  chapterTitle: { textAlign: 'center', marginBottom: 12 },
  chapterTitleFirst: { textAlign: 'center', marginTop: PT_PER_INCH * 2, marginBottom: 12 },
  // Title page
  contact: { lineHeight: 1.2 },
  wordCount: { textAlign: 'right', lineHeight: 1.2, marginTop: 0 },
  titleBlock: { textAlign: 'center', marginTop: PT_PER_INCH * 3 },
  byline: { textAlign: 'center', lineHeight: 1.2 },
});

function surname(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : 'Author';
}

function titleKeyword(title: string): string {
  const stop = new Set(['the', 'a', 'an', 'of', 'and', 'to', 'in', 'on']);
  const words = title.trim().split(/\s+/).filter(Boolean);
  const word = words.find(w => !stop.has(w.toLowerCase())) ?? words[0] ?? 'UNTITLED';
  return word.replace(/[^\p{L}\p{N}]/gu, '').toUpperCase() || 'UNTITLED';
}

function runStyle(run: ExportRun): Record<string, string> {
  const style: Record<string, string> = {};
  if (run.bold) style.fontWeight = 'bold';
  if (run.italic) style.fontStyle = 'italic';
  const deco: string[] = [];
  if (run.underline) deco.push('underline');
  if (run.strikethrough) deco.push('line-through');
  if (deco.length) style.textDecoration = deco.join(' ');
  return style;
}

function ParagraphView({ p, first }: { p: ExportParagraph; first: boolean }) {
  if (p.sceneBreak) {
    return <Text style={styles.sceneBreak}>{SCENE_BREAK_GLYPH}</Text>;
  }
  const align =
    p.align === 'center' ? 'center'
    : p.align === 'right' ? 'right'
    : p.align === 'justify' ? 'justify'
    : 'left';
  const base = first || p.align !== 'left' ? styles.paragraphFirst : styles.paragraph;
  return (
    <Text style={{ ...base, textAlign: align as 'left' }}>
      {p.runs.length === 0
        ? ' '
        : p.runs.map((run, i) => (
            <Text key={i} style={runStyle(run)}>
              {run.text}
            </Text>
          ))}
    </Text>
  );
}

function ChapterView({ chapter, isFirst }: { chapter: ExportChapter; isFirst: boolean }) {
  // The first body (non-scene-break) paragraph is flush-left; the rest indent.
  const firstBodyIndex = chapter.paragraphs.findIndex(p => !p.sceneBreak);
  return (
    <View break={!isFirst}>
      <Text style={isFirst ? styles.chapterTitleFirst : styles.chapterTitle}>{chapter.title}</Text>
      {chapter.paragraphs.map((p, i) => (
        <ParagraphView key={i} p={p} first={i === firstBodyIndex} />
      ))}
    </View>
  );
}

function TitlePage({ model }: { model: ManuscriptModel }) {
  const { author, title } = model;
  const words = roundWordCount(model.totalWordCount);
  return (
    <Page size="LETTER" style={styles.page}>
      <View>
        {author.name ? <Text style={styles.contact}>{author.name}</Text> : null}
        {author.address
          ? author.address.split('\n').map((line, i) => (
              <Text key={i} style={styles.contact}>
                {line}
              </Text>
            ))
          : null}
        {author.email ? <Text style={styles.contact}>{author.email}</Text> : null}
      </View>
      <Text style={styles.wordCount}>About {words.toLocaleString()} words</Text>
      <View style={styles.titleBlock}>
        <Text>{title.toUpperCase()}</Text>
        <Text style={styles.byline}>by {author.name || 'Anonymous'}</Text>
      </View>
    </Page>
  );
}

function ManuscriptDocument({ model }: { model: ManuscriptModel }) {
  const headerText = `${surname(model.author.name)} / ${titleKeyword(model.title)} / `;
  return (
    <Document title={model.title} author={model.author.name || 'Zagafy'}>
      {model.options.titlePage ? <TitlePage model={model} /> : null}
      <Page size="LETTER" style={styles.page}>
        <Text
          style={styles.header}
          fixed
          render={({ pageNumber }) => `${headerText}${pageNumber}`}
        />
        {model.chapters.map((chapter, i) => (
          <ChapterView key={i} chapter={chapter} isFirst={i === 0} />
        ))}
      </Page>
    </Document>
  );
}

export async function buildManuscriptPdf(model: ManuscriptModel): Promise<Buffer> {
  if (model.options.edition) return bookPdf(model, model.options.edition);
  return renderToBuffer(<ManuscriptDocument model={model} />);
}

const family = 'Bindery';
Font.register({
  family,
  fonts: [400, 700].flatMap(weight => (['normal', 'italic'] as const).map(style => ({
    src: path.join(process.cwd(), 'node_modules/@fontsource/eb-garamond/files',
      `eb-garamond-latin-${weight}-${style}.woff`),
    fontWeight: weight, fontStyle: style,
  }))),
});

function Ornament() {
  return <Svg width={84} height={10} viewBox="0 0 84 10" style={{ alignSelf: 'center', marginBottom: 17 }}>
    <Path d="M0 5H33 M51 5H84 M35 5Q40 4 42 1Q44 4 49 5Q44 6 42 9Q40 6 35 5Z" stroke="#29231d" fill="#29231d" strokeWidth={0.55}/>
  </Svg>;
}

async function bookPdf(model: ManuscriptModel, e: Edition) {
  const sections = sectionsFor(model, e);
  const { width, height, margin, opening } = measures(e);
  const plain = e.layout === 'plain';
  const starts = new Map<string, number>();
  // A first pass measures actual wrapped pages. The reserved number column
  // keeps the contents layout identical when page references are filled in.
  const render = (measure: boolean) => renderToBuffer(
    <Document title={model.title} author={model.author.name} language={e.language}>
      {sections.map(s => <Page key={s.id} size={[width, height]} bookmark={s.label}
        style={{ fontFamily: family, paddingHorizontal: margin, paddingVertical: 52,
          fontSize: e.size, color: '#171412' }}>
        <Text fixed style={{ position: 'absolute', fontSize: 10, bottom: 23, left: margin, right: margin,
          textAlign: 'center' }} render={({ pageNumber, subPageNumber }) => {
          if (measure && subPageNumber === 1) starts.set(s.id, pageNumber);
          return e.pageNumbers && listed(s) ? String(pageNumber) : '';
        }}/>
        <View id={s.id} style={{ marginTop: s.centered ? height * .19 : opening }} minPresenceAhead={e.size * e.leading * 2}>
          {s.kicker ? <Text style={{ textAlign: 'center', letterSpacing: 2, fontSize: 10, marginBottom: 10 }}>{s.kicker}</Text> : null}
          {s.heading ? <Text style={{ fontSize: s.kind === 'title' ? 30 : 23, lineHeight: 1.16, marginBottom: 17,
            textAlign: plain && !s.centered ? 'left' : 'center' }}>{s.heading.normalize('NFC')}</Text> : null}
          {!plain && (s.kind === 'chapter' || s.kind === 'title') ? <Ornament/> : null}
        </View>
        {s.kind === 'contents' && sections.filter(listed).map(item =>
          <View key={item.id} wrap={false} style={{ flexDirection: 'row', paddingVertical: 4, alignItems: 'flex-start' }}>
            <Link src={'#' + item.id} style={{ flex: 1, color: '#171412', textDecoration: 'none' }}>{item.label.normalize('NFC')}</Link>
            {e.pageNumbers ? <Text style={{ width: 34, textAlign: 'right' }}>{starts.get(item.id) ?? ' '}</Text> : null}
          </View>)}
        {s.paragraphs.map((p, i) => {
          const { align, space, indent, separator } = paragraphStyle(e, s, i);
          return <Text key={i} orphans={2} widows={2} minPresenceAhead={p.sceneBreak ? e.size * 2 : 0}
            style={{ textAlign: align, lineHeight: e.leading, marginTop: space ? e.size * .7 : 0,
              marginBottom: p.sceneBreak ? e.size * .7 : 0, fontStyle: s.centered ? 'italic' : 'normal',
              fontSize: s.kind === 'title' ? 17 : s.kind === 'copyright' ? 10 : e.size }}>
            {p.sceneBreak ? separator : p.runs.map((r, j) =>
              <Text key={j} style={{ ...runStyle(r), textIndent: !j && indent ? e.size * 1.25 : 0 }}>{r.text.normalize('NFC').replaceAll('\t', '    ')}</Text>)}
          </Text>;
        })}
      </Page>)}
    </Document>
  );
  if (e.contents && e.pageNumbers) await render(true);
  return render(false);
}
