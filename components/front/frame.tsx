'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ArrowRight, Feather, Languages, Menu, Moon, Sun, X } from 'lucide-react';
import { WorkspaceLighting, useWorkspaceSettings } from '@/components/folio/preferences';
import { useProfile } from '@/hooks/use-profile';
import type { Lighting } from '@/lib/folio/preferences';
import { entryFor, type Start } from '@/lib/folio/entry';

const Visitor = createContext({ accounts: false, signedIn: false });
export const useVisitor = () => useContext(Visitor);

export function Begin({ start, label }: { start?: Start; label?: string }) {
  const t = useTranslations('marketing');
  const { signedIn } = useVisitor();
  const entry = entryFor({ start });
  return <Link className="front-button" href={signedIn ? entry.afterSignin : entry.signup}>
    {label ?? t(signedIn ? 'desk' : 'begin')} <ArrowRight size={17}/>
  </Link>;
}

function Brand() {
  return <Link className="front-brand" href="/welcome">
    <span aria-hidden="true"><Feather size={23}/></span> Zagafy
  </Link>;
}

const pages = ['features', 'pricing', 'about', 'blog', 'docs'] as const;

function Header({ simple }: { simple: boolean }) {
  const t = useTranslations('marketing');
  const { accounts, signedIn } = useVisitor();
  const locale = useLocale();
  const { setPreferences } = useProfile();
  const { prefs, change, error } = useWorkspaceSettings();
  const [menu, setMenu] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const path = usePathname();
  useEffect(() => {
    if (!menu) return;
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      setMenu(false);
      opener.current?.focus();
    }
    function outside(e: Event) {
      if (!header.current?.contains(e.target as Node)) setMenu(false);
    }
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [menu]);
  const session = signedIn || !accounts
    ? <Link href="/" prefetch={false}>{t('desk')}</Link>
    : <Link href="/sign-in">{t('nav.signIn')}</Link>;
  return <header ref={header} className="front-header" onClick={e => {
    if ((e.target as Element).closest('a')) setMenu(false);
  }}>
    <div className="front-width front-nav">
      <Brand/>
      {!simple && <button type="button" className="front-menu" ref={opener} aria-expanded={menu}
        aria-label={t(menu ? 'nav.closeMenu' : 'nav.openMenu')} aria-controls="front-pages"
        onClick={() => setMenu(open => !open)}>{menu ? <X/> : <Menu/>}</button>}
      {!simple && <nav id="front-pages" data-open={menu} aria-label={t('nav.main')}>
        {pages.map(page => <Link key={page} href={'/' + page}
          aria-current={path === '/' + page ? 'page' : undefined}>{t('nav.' + page)}</Link>)}
        <div className="compact-session">{session}{!signedIn && <Begin/>}</div>
      </nav>}
      <div className="front-actions">
        <label className="front-pref" title={t('language')}>
          <Languages size={17}/><span>{locale.toUpperCase()}</span>
          <select aria-label={t('language')} value={locale}
            onChange={e => setPreferences({ uiLocale: e.target.value === 'es' ? 'es' : 'en' })}>
            <option value="en">English</option><option value="es">Español</option>
          </select>
        </label>
        <label className="front-pref front-light" title={t('light')}>
          <Sun size={19}/><Moon size={18}/>
          <select aria-label={t('light')} value={prefs.light}
            onChange={e => change({ light: e.target.value as Lighting })}>
            <option value="auto">{t('clock')}</option>
            <option value="day">Bindery</option><option value="night">Lamplight</option>
          </select>
        </label>
        {!simple && <div className="wide-session">{session}</div>}
        {!simple && !signedIn && <Begin/>}
      </div>
    </div>
    {error && <p role="alert">{error}</p>}
  </header>;
}

export function Front({ children, accounts, signedIn = false, simple = false }: {
  children: React.ReactNode; accounts: boolean; signedIn?: boolean; simple?: boolean;
}) {
  const t = useTranslations('marketing');
  const path = usePathname();
  return <Visitor.Provider value={{ accounts, signedIn }}>
    <WorkspaceLighting/>
    <div className="front" data-simple={simple}>
      <Header simple={simple} key={path}/>
      <main id="main-content">{children}</main>
      <footer className="front-footer">
        <div className="front-width">
          <Brand/>
          {!simple && <nav aria-label={t('nav.footer')}>
            {pages.map(page => <Link key={page} href={'/' + page}>{t('nav.' + page)}</Link>)}
          </nav>}
          <div><Link href="/privacy">{t('footer.privacy')}</Link><Link href="/terms">{t('footer.terms')}</Link></div>
          <small>{t('footer.rights', { year: String(new Date().getFullYear()) })}</small>
        </div>
      </footer>
    </div>
  </Visitor.Provider>;
}
