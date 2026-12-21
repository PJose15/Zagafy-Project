import '../folio.css';
import '../front.css';
import { isAuthEnabled } from '@/lib/auth';
import { Front } from '@/components/front/frame';

export const metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <Front simple accounts={isAuthEnabled()}>{children}</Front>;
}
