'use client';

import '../folio.css';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Feather } from 'lucide-react';
import { WorkspaceLighting } from '@/components/folio/preferences';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations('arrival');
  const signup = usePathname().startsWith('/sign-up');
  return (
    <main className="folio arrival" id="main-content">
      <WorkspaceLighting />
      <div className="arrival-intro">
        <div className="small-caps"><Feather size={19} /> Zagafy</div>
        <h1>{t(signup ? 'welcome' : 'return')}</h1>
        <p>{t(signup ? 'paths' : 'resume')}</p>
      </div>
      {children}
    </main>
  );
}
