import { SignIn } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { isAuthEnabled } from '@/lib/auth';
import { entryFor, type EntryQuery } from '@/lib/folio/entry';
import { accountAppearance } from '../../_components/account-appearance';
import { Arrival } from '../../_components/arrival';

export const metadata = { title: 'Sign in — Zagafy' };

export default async function SignInPage({ searchParams }: { searchParams: Promise<EntryQuery> }) {
  const { plan, interval, start } = await searchParams;
  const entry = entryFor({ plan, interval, start });
  const enabled = isAuthEnabled();
  if (enabled && (await auth()).userId) redirect(entry.afterSignin);

  return <Arrival signup={false} query={{ plan, interval, start }}>
    {enabled && <SignIn appearance={accountAppearance} signUpUrl={entry.signup} signUpForceRedirectUrl={entry.afterSignup}
      forceRedirectUrl={entry.afterSignin}/>}
  </Arrival>;
}
