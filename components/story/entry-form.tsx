'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useStory, type CanonStatus } from '@/lib/store';
import { WORLD_BIBLE_CATEGORIES, type WorldBibleCategory } from '@/lib/types/world-bible';
import { type Entry, type Kind, keyOf, putEntry, setPin } from '@/lib/folio/story-index';

type Props = {
  kind: Kind;
  entry?: Entry;
  chapterId?: string;
  initialText?: string;
  pair?: [string, string];
  onDone: (key: string) => void;
  cancel: () => void;
};

const emptyState = {
  emotionalState: '', visibleGoal: '', hiddenNeed: '', currentFear: '', dominantBelief: '',
  emotionalWound: '', pressureLevel: 'Low', currentKnowledge: '', indicator: 'stable',
} as const;

export function EntryForm({ kind, entry, pair, initialText = '', chapterId, onDone, cancel }: Props) {
  const t = useTranslations('storyIndex');
  const common = useTranslations('common');
  const canon = useTranslations('canonStatus');
  const bible = useTranslations('bible');
  const { state, setState } = useStory();
  const [error, setError] = useState('');
  const cast = state.characters;
  const rel = entry?.kind === 'relationship' ? entry : undefined;
  const [from, setFrom] = useState(rel?.from.id ?? pair?.[0] ?? cast[0]?.id);
  const [trust, setTrust] = useState(rel?.value.trustLevel ?? 50);
  const [tension, setTension] = useState(rel?.value.tensionLevel ?? 50);
  const character = entry?.kind === 'character' ? entry.value : undefined;
  const place = entry?.kind === 'place' ? entry.value : undefined;
  const event = entry?.kind === 'event' ? entry.value : undefined;
  const rule = entry?.kind === 'rule' ? entry.value : undefined;
  const lore = entry?.kind === 'lore' ? entry.value : undefined;
  const adding = !entry;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (name: string) => String(data.get(name) ?? '').trim();
    const id = entry && entry.kind !== 'relationship' ? entry.value.id : crypto.randomUUID();
    const canonStatus = read('canon') as CanonStatus;
    const base = { id, source: 'user-entered' as const };
    const title = read('title');
    const description = read('description');
    if (kind !== 'relationship' && !title) return setError(t('required'));
    let record: Entry;
    switch (kind) {
      case 'character':
        record = { kind, value: {
          ...base, relationships: '', ...character, canonStatus, name: title, role: read('role'), description,
          coreIdentity: read('identity'), currentState: {
            ...emptyState, ...character?.currentState, emotionalState: read('emotion'), visibleGoal: read('goal'),
          },
        } };
        break;
      case 'relationship': {
        const source = cast.find(c => c.id === from);
        const target = cast.find(c => c.id === (rel?.to.id ?? read('target')));
        if (!source || !target || source.id === target.id) return setError(t('needTwo'));
        if (!rel && source.dynamicRelationships?.some(r => r.targetId === target.id)) return setError(t('duplicate'));
        record = { kind, from: source, to: target, value: {
          targetId: target.id, dynamics: description, trustLevel: trust, tensionLevel: tension,
        } };
        break;
      }
      case 'event':
        record = { kind, value: { ...base, ...event, canonStatus, date: read('date'), description: title, impact: description } };
        break;
      case 'place':
        record = { kind, value: { ...base, associatedRules: [], ...place, canonStatus, name: title, description,
          importance: read('importance') } };
        break;
      case 'rule':
        record = { kind, value: { ...base, ...rule, canonStatus, category: read('category'), rule: title } };
        break;
      case 'lore': {
        const category = read('category') as WorldBibleCategory;
        if (state.world_bible.some(item => item.id !== id && item.category === category &&
            item.title.trim().toLowerCase() === title.toLowerCase())) return setError(t('duplicateLore'));
        record = { kind, value: { id, source: 'user-written', ...lore, title, content: description,
          category, canonStatus, lastUpdated: new Date().toISOString() } };
        break;
      }
    }
    const key = keyOf(record);
    const pin = data.has('pin');
    setState(prev => {
      const next = putEntry(prev, record);
      return chapterId && adding && pin ? setPin(next, chapterId, key, true) : next;
    });
    onDone(key);
  }

  function input(name: string, label: string, value?: string, rows = 0) {
    const props = { name, defaultValue: value ?? '', required: name === 'title' };
    return <label>{label}{rows ? <textarea {...props} rows={rows} /> : <input {...props} />}</label>;
  }

  return (
    <form className="story-form" onSubmit={submit}>
      <h3>{t((adding ? 'new.' : 'edit.') + kind)}</h3>
      {kind === 'character' && <>
        {input('title', t('name'), character?.name ?? initialText)}
        {input('role', t('role'), character?.role)}
        {input('description', t('description'), character?.description, 3)}
        {input('identity', t('identity'), character?.coreIdentity, 2)}
        {input('goal', t('goal'), character?.currentState?.visibleGoal)}
        {input('emotion', t('emotion'), character?.currentState?.emotionalState)}
      </>}
      {kind === 'relationship' && <>
        {rel ? <p>{rel.from.name} → {rel.to.name}</p> : <>
          <label>{t('from')}<select value={from} onChange={e => setFrom(e.target.value)}>
            {cast.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <label>{t('toward')}<select key={from} required name="target" defaultValue={pair?.[1]}>
            {cast.filter(c => c.id !== from).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        </>}
        <p className="story-hint">{t('direction')}</p>
        {input('description', t('dynamics'), rel?.value.dynamics ?? initialText, 3)}
        <label>{t('trust')} · {trust}<input aria-label={t('trust')} type="range" min={0} max={100}
          value={trust} onChange={e => setTrust(e.target.valueAsNumber)} /></label>
        <label>{t('tension')} · {tension}<input aria-label={t('tension')} type="range" min={0} max={100}
          value={tension} onChange={e => setTension(e.target.valueAsNumber)} /></label>
      </>}
      {kind === 'event' && <>
        {input('date', t('when'), event?.date)}
        {input('title', t('what'), event?.description ?? initialText, 3)}
        {input('description', t('impact'), event?.impact, 3)}
      </>}
      {kind === 'place' && <>
        {input('title', t('placeName'), place?.name ?? initialText)}
        {input('description', t('description'), place?.description, 4)}
        {input('importance', t('importance'), place?.importance, 2)}
      </>}
      {kind === 'rule' && <>
        {input('category', t('category'), rule?.category)}
        {input('title', t('ruleText'), rule?.rule ?? initialText, 4)}
      </>}
      {kind === 'lore' && <>
        <label>{t('category')}<select name="category" defaultValue={lore?.category}>
          {WORLD_BIBLE_CATEGORIES.map(c => <option key={c} value={c}>{bible('category.' + c)}</option>)}
        </select></label>
        {input('title', t('title'), lore?.title ?? initialText)}
        {input('description', t('content'), lore?.content, 6)}
      </>}
      {kind !== 'relationship' && <label>{t('status')}
        <select name="canon" defaultValue={entry && entry.kind !== 'relationship' ? entry.value.canonStatus ?? 'draft' : 'draft'}>
          {['draft', 'flexible', 'confirmed', 'discarded'].map(s => <option key={s} value={s}>{canon(s)}</option>)}
        </select>
      </label>}
      {chapterId && adding && <label className="story-check"><input type="checkbox" name="pin" defaultChecked />{t('pin')}</label>}
      {error && <p role="alert">{error}</p>}
      <div className="story-actions">
        <button type="submit" className="story-primary">{common('save')}</button>
        <button type="button" onClick={cancel}>{common('cancel')}</button>
      </div>
    </form>
  );
}
