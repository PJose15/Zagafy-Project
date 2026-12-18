import '../folio.css';
import '../front.css';
import { auth } from '@clerk/nextjs/server';
import { isAuthEnabled } from '@/lib/auth';
import { Front } from '@/components/front/frame';

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const accounts = isAuthEnabled();
  const signedIn = accounts && Boolean((await auth()).userId);
  return <Front accounts={accounts} signedIn={signedIn}>{children}</Front>;
}
