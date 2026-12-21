'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowRight, Feather, FileUp, NotebookPen } from 'lucide-react';
import { Begin, useVisitor } from '@/components/front/frame';
import { entryFor } from '@/lib/folio/entry';
import { Tour } from './tour';

export function StartingPoints() {
  const t = useTranslations('marketing.start');
  const { signedIn } = useVisitor();
  return <section className="starting" id="begin" aria-labelledby="start-heading">
    <div className="front-width">
      <div className="front-ornament" aria-hidden="true"/>
      <h2 id="start-heading">{t('title')}</h2>
      <div className="start-links">
        {([['draft', Feather], ['outline', NotebookPen], ['import', FileUp]] as const).map(([path, Icon]) => {
          const link = entryFor({ start: path });
          return <Link key={path} href={signedIn ? link.afterSignin : link.signup}>
            <Icon size={24}/><h3>{t(path)}</h3><p>{t(path + 'Detail')}</p><ArrowRight size={21}/>
          </Link>;
        })}
      </div>
      <Link href="/pricing" className="front-link">{t('compare')} <ArrowRight size={16}/></Link>
    </div>
  </section>;
}

export function Welcome() {
  const t = useTranslations('marketing.home');
  const { signedIn } = useVisitor();
  return <>
    <section className="front-hero">
      <div className="front-width">
        <div className="front-hero-copy">
          <div className="front-kicker">{t('kicker')}</div>
          <h1>{t('heading')} <em>{t('ending')}</em></h1>
          <p>{t('intro')}</p>
          <div className="front-ctas">
            <Begin/><a className="front-link" href="#inside">{t('explore')} <ArrowDown size={16}/></a>
          </div>
          {!signedIn && <small>{t('note')}</small>}
        </div>
        <div className="front-plate" aria-hidden="true"/>
      </div>
    </section>
    <Tour/>
    <section className="front-letter">
      <div className="front-width">
        <div className="front-kicker">{t('letter')}</div>
        <h2>{t('reason')}</h2>
        <p>{t('body')}</p>
        <Link className="front-link" href="/about">{t('read')} <ArrowRight size={16}/></Link>
      </div>
    </section>
    <StartingPoints/>
  </>;
}
