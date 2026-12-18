import { SignUp } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { isAuthEnabled } from '@/lib/auth';
import { entryFor, type EntryQuery } from '@/lib/folio/entry';
import { accountAppearance } from '../../_components/account-appearance';
import { Arrival } from '../../_components/arrival';

export const metadata = { title: 'Start a book — Zagafy' };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<EntryQuery> }) {
  const { plan, interval, start } = await searchParams;
  const entry = entryFor({ plan, interval, start });
  const enabled = isAuthEnabled();
  if (enabled && (await auth()).userId) redirect(entry.afterSignin);

  return <Arrival signup={true} query={{ plan, interval, start }}>
    {enabled && <SignUp appearance={accountAppearance} signInUrl={entry.signin} signInForceRedirectUrl={entry.afterSignin}
      forceRedirectUrl={entry.afterSignup}/>}
  </Arrival>;
}
