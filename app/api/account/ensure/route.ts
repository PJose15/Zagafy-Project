import { currentUser } from '@clerk/nextjs/server';
import { eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { db, isDatabaseConfigured } from '@/db/client';
import { users } from '@/db/schema';
import { requireCloudUser, isAuthError } from '@/lib/auth';
import { err, ok } from '@/lib/api-response';
import { rateLimit } from '@/lib/rate-limit';
import { sendEmail } from '@/lib/email';

export const runtime = 'nodejs';

// A first sign-in can beat user.created. Only the authenticated Clerk profile
// may supply identity. The database defaults to Free and owns all entitlements.
export async function POST(req: NextRequest) {
  const session = await requireCloudUser();
  if (isAuthError(session)) return session;
  const { userId } = session;
  if (req.headers.get('x-zagafy-account') !== userId) {
    return err('forbidden', 'Reopen the signed-in workspace.', 403);
  }
  const limited = await rateLimit(req, { maxRequests: 10, windowMs: 60_000 });
  if (limited) return limited;
  const pending = () => err('upstream_unavailable', 'Account setup is temporarily unavailable.', 503);
  if (!isDatabaseConfigured()) return pending();
  try {
    const database = db();
    const [existing] = await database.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
    if (existing) return ok({ ready: true });
    const profile = await currentUser();
    if (!profile || profile.id !== userId || profile.banned || profile.locked) return pending();
    const primary = profile.emailAddresses.find(address => address.id === profile.primaryEmailAddressId);
    if (!primary?.emailAddress || primary.verification?.status !== 'verified') return pending();

    const name = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || null;
    // Never associate a new Clerk identity with another user's matching email.
    // The unique email constraint must fail closed on a conflict with another id.
    const [created] = await database.insert(users)
      .values({ id: userId, email: primary.emailAddress, name })
      .onConflictDoNothing({ target: users.id }).returning({ id: users.id });
    if (created && process.env.ZAGAFY_STAGING !== 'true') {
      const data: Record<string, string> = {};
      if (name) data.name = name;
      if (process.env.APP_URL) data.appUrl = process.env.APP_URL;
      await sendEmail({ to: primary.emailAddress, template: 'welcome', data });
    }
    return ok({ ready: true });
  } catch {
    // Database and provider errors may contain credentials or personal data.
    return pending();
  }
}
