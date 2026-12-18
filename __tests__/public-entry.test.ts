import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { entryFor } from '@/lib/folio/entry';

const session = vi.hoisted(() => ({
  userId: null as string | null,
  protect: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ isAuthEnabled: () => true }));
vi.mock('@clerk/nextjs/server', async importOriginal => {
  const original = await importOriginal<typeof import('@clerk/nextjs/server')>();
  const auth = Object.assign(async () => ({ userId: session.userId }), { protect: session.protect });
  return { ...original, clerkMiddleware: (run: (a: typeof auth, req: NextRequest) => unknown) =>
    (req: NextRequest) => run(auth, req) };
});

import { middleware } from '@/middleware';

describe('public front door with accounts enabled', () => {
  const visit = (path: string) => middleware(new NextRequest(new URL(path, 'https://example.org')));
  beforeEach(() => {
    session.userId = null;
    session.protect.mockReset();
  });

  it('directs signed-out visitors to the public page and leaves the editor protected', async () => {
    const response = await visit('/');
    expect(response?.headers.get('location')).toBe('https://example.org/welcome');
    const welcome = await visit('/welcome');
    expect(welcome?.headers.get('content-security-policy')).toContain('nonce-');
    expect(session.protect).not.toHaveBeenCalled();
    await visit('/write');
    expect(session.protect).toHaveBeenCalledOnce();
  });

  it('keeps the desk and onboarding at the root for returning authors', async () => {
    session.userId = 'sample';
    expect((await visit('/?welcome=1'))?.headers.get('location')).toBeNull();
    expect(session.protect).toHaveBeenCalledOnce();
  });
});

describe('account destinations', () => {
  it('keeps the chosen task across sign-up and sign-in', () => {
    expect(entryFor({}).afterSignup).toBe('/?welcome=1');
    expect(entryFor({}).afterSignin).toBe('/');
    expect(entryFor({ start: 'outline' }).afterSignup).toBe('/genesis');
    expect(entryFor({ start: 'import' }).afterSignin).toBe('/import');
  });

  it('takes a paid choice to review without opening checkout', () => {
    const entry = entryFor({ plan: 'studio', interval: 'yearly' });
    expect(entry.afterSignup).toBe('/pricing?plan=studio&interval=yearly#review');
    expect(entry.afterSignin).toBe(entry.afterSignup);
    expect(entry.signin).toBe('/sign-in?plan=studio&interval=yearly');
  });

  it('ignores unrecognized plans, amounts, multiple values and destinations', () => {
    expect(entryFor({ start: '//other.example.org' }).afterSignup).toBe('/?welcome=1');
    expect(entryFor({ plan: 'constructor', interval: 'monthly' }).plan).toBeUndefined();
    expect(entryFor({ plan: 'writer', interval: 'daily' }).signup).toBe('/sign-up');
    expect(entryFor({ plan: ['writer','author'], interval: 'monthly' }).plan).toBeUndefined();
  });
});
