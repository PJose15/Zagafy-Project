'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRight, ArrowRightLeft, ArrowUp, ArrowDown, ChevronRight, Link2, Unlink, Pencil, Pin, PinOff, Trash2, Feather } from 'lucide-react';
import { useStory, type Chapter } from '@/lib/store';
import { useConfirm } from '@/components/confirm-dialog';
import { writeUrl } from '@/lib/folio/bookmark';
import {
  connect, connections, keyOf, linkedChapters, moveEvent, removeEntry, setPin, titleOf, type Entry,
} from '@/lib/folio/story-index';

export function EntryDetail({ entry, entries, chapter, open, edit, removed, reverse }: {
  entry: Entry; entries: Entry[]; chapter?: Chapter;
  reverse: (from: string, to: string) => void;
  open: (entry: Entry) => void; edit: () => void; removed: () => void;
}) {
  const { state, setState } = useStory();
  const { confirm } = useConfirm();
  const t = useTranslations('storyIndex');
  const canon = useTranslations('canonStatus');
  const common = useTranslations('common');
  const bible = useTranslations('bible');
  const [linking, setLinking] = useState(false);
  const [pinning, setPinning] = useState(false);
  const key = keyOf(entry);
  const pinned = chapter?.storyRefs?.includes(key);
  const chapters = linkedChapters(state.chapters, key);
  const available = state.chapters.filter(ch => !chapters.includes(ch));
  const links = connections(state, key);
  const inherent = entries.filter(item => {
    if (entry.kind === 'character' && item.kind === 'relationship') {
      return [item.from.id, item.to.id].includes(entry.value.id);
    }
    if (entry.kind === 'relationship' && item.kind === 'character') {
      return [entry.from.id, entry.to.id].includes(item.value.id);
    }
    return false;
  });
  const related = entries.filter(item => links.has(keyOf(item)) && !inherent.includes(item));
  const choices = entries.filter(item => item !== entry && !links.has(keyOf(item)) && !inherent.includes(item));
  const eventIndex = entry.kind === 'event' ? state.timeline_events.findIndex(e => e.id === entry.value.id) : -1;
  const opposite = entry.kind === 'relationship' ? entries.find(e =>
    e.kind === 'relationship' && e.from.id === entry.to.id && e.to.id === entry.from.id) : undefined;
  const label = t('singular.' + entry.kind);
  const title = titleOf(entry);
  function field(name: string, value?: string) {
    return value?.trim() ? <div className="story-field"><dt>{name}</dt><dd>{value}</dd></div> : null;
  }
  async function erase() {
    const yes = await confirm({
      title: t('eraseTitle', { title: title.slice(0, 90) }),
      message: t(entry.kind === 'character' ? 'eraseCharacter' : 'erase'),
      confirmLabel: common('delete'), variant: 'danger',
    });
    if (yes) {
      setState(prev => removeEntry(prev, key));
      removed();
    }
  }
  return (
    <article className="entry-detail">
      <div className="entry-caption">
        <span>{label}</span>
        {entry.kind !== 'relationship' && <span>{canon(entry.value.canonStatus ?? 'draft')}</span>}
      </div>
      <h3 className={entry.kind === 'relationship' ? 'sr-only' : ''}>{title}</h3>
      {entry.kind === 'relationship' && <>
        <div className="story-pair">
          {[entry.from, entry.to].map(person => <button type="button" key={person.id} onClick={() => {
            const profile = entries.find(item => item.kind === 'character' && item.value.id === person.id);
            if (profile) open(profile);
          }}>
            <span aria-hidden="true">{person.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')}</span>
            {person.name}
          </button>)}
          <ArrowRight size={21} aria-hidden="true"/>
        </div>
        <button type="button" className="story-quiet story-reverse" onClick={() =>
          opposite ? open(opposite) : reverse(entry.to.id, entry.from.id)}>
          <ArrowRightLeft size={15}/>{t(opposite ? 'viewOther' : 'addOther', { name: entry.to.name })}
        </button>
      </>}
      <div className="story-actions">
        {chapter && <button type="button" aria-pressed={!!pinned}
          onClick={() => setState(prev => setPin(prev, chapter.id, key, !pinned))}>
          {pinned ? <PinOff size={15}/> : <Pin size={15}/>}{t(pinned ? 'unpin' : 'pin')}
        </button>}
        <button type="button" onClick={edit}><Pencil size={14}/>{t('editAction')}</button>
        {entry.kind === 'event' && state.timeline_events.length > 1 && <>
          <button type="button" aria-label={t('earlier')} title={t('earlier')} disabled={eventIndex <= 0}
            onClick={() => setState(prev => moveEvent(prev, entry.value.id, -1))}><ArrowUp size={16}/></button>
          <button type="button" aria-label={t('later')} title={t('later')} disabled={eventIndex === state.timeline_events.length - 1}
            onClick={() => setState(prev => moveEvent(prev, entry.value.id, 1))}><ArrowDown size={16}/></button>
        </>}
      </div>
      <dl className="story-fields">
        {entry.kind === 'character' && <>
          {field(t('role'), entry.value.role)}
          {field(t('description'), entry.value.description)}
          {field(t('identity'), entry.value.coreIdentity)}
          {field(t('goal'), entry.value.currentState?.visibleGoal)}
          {field(t('emotion'), entry.value.currentState?.emotionalState)}
          {field(t('knowledge'), entry.value.currentState?.currentKnowledge)}
          {field(t('fear'), entry.value.currentState?.currentFear)}
          {field(t('ties'), entry.value.relationships)}
        </>}
        {entry.kind === 'relationship' && <>
          {field(t('dynamics'), entry.value.dynamics)}
          <div className="story-meter"><dt>{t('trust')} · {entry.value.trustLevel}</dt>
            <dd><meter aria-label={t('trust')} value={entry.value.trustLevel} max={100}/></dd></div>
          <div className="story-meter tension"><dt>{t('tension')} · {entry.value.tensionLevel}</dt>
            <dd><meter aria-label={t('tension')} value={entry.value.tensionLevel} max={100}/></dd></div>
        </>}
        {entry.kind === 'event' && <>
          {field(t('when'), entry.value.date)}{field(t('impact'), entry.value.impact)}
        </>}
        {entry.kind === 'place' && <>
          {field(t('description'), entry.value.description)}
          {field(t('importance'), entry.value.importance)}
          {field(t('rulesHere'), entry.value.associatedRules?.join('\n'))}
        </>}
        {entry.kind === 'rule' && field(t('category'), entry.value.category)}
        {entry.kind === 'lore' && <>
          {field(t('category'), bible('category.' + entry.value.category))}
          {field(t('content'), entry.value.content)}
        </>}
      </dl>
      <section className="entry-links">
        <h4>{t('related')}</h4>
        {[...(entry.kind === 'relationship' ? [] : inherent), ...related].map(item => <div className="linked-line" key={keyOf(item)}>
          <button type="button" onClick={() => open(item)}>
            <small>{t('singular.' + item.kind)}</small>{titleOf(item)}<ChevronRight size={15}/>
          </button>
          {!inherent.includes(item) && <button type="button" aria-label={t('disconnect', { title: titleOf(item) })}
            onClick={() => setState(prev => connect(prev, key, keyOf(item), false))}><Unlink size={14}/></button>}
        </div>)}
        {choices.length > 0 && <button className="story-quiet" type="button" aria-expanded={linking}
          onClick={() => setLinking(!linking)}><Link2 size={15}/>{t('connect')}</button>}
        {linking && choices.length > 0 && <select aria-label={t('pick')} defaultValue="" onChange={e => {
          const other = e.target.value;
          if (other) setState(prev => connect(prev, key, other, true));
          setLinking(false);
        }}>
          <option value="">{t('pick')}</option>
          {choices.map(item => <option key={keyOf(item)} value={keyOf(item)}>
            {t('singular.' + item.kind)} · {titleOf(item)}
          </option>)}
        </select>}
        {!choices.length && (!inherent.length || entry.kind === 'relationship') && !related.length && <p className="story-hint">{t('noLinks')}</p>}
      </section>
      <section className="entry-links">
        <h4>{t('chapters')}</h4>
        {chapters.map(ch => <div className="linked-line" key={ch.id}>
          {chapter?.id === ch.id ? <span>{ch.title} · {t('here')}</span> : <>
            <Link href={writeUrl(ch.id) + '&reference=1&entry=' + encodeURIComponent(key)}>
              <Feather size={14}/>{ch.title}
            </Link>
            <button type="button" aria-label={t('detach', { title: ch.title })}
              onClick={() => setState(prev => setPin(prev, ch.id, key, false))}><PinOff size={15}/></button>
          </>}
        </div>)}
        {!chapters.length && <p className="story-hint">{t('unpinned')}</p>}
        {!chapter && available.length > 0 && <>
          <button className="story-quiet" type="button" aria-expanded={pinning} onClick={() => setPinning(!pinning)}>
            <Pin size={14}/>{t('chooseChapter')}
          </button>
          {pinning && <select aria-label={t('chooseChapter')} defaultValue="" onChange={e => {
            const id = e.target.value;
            if (id) setState(prev => setPin(prev, id, key, true));
            setPinning(false);
          }}>
            <option value="">{t('chooseChapter')}</option>
            {available.map(ch => <option key={ch.id} value={ch.id}>{ch.title}</option>)}
          </select>}
        </>}
      </section>
      <button className="story-quiet delete-entry" type="button" onClick={erase}><Trash2 size={14}/>{common('delete')}</button>
    </article>
  );
}
