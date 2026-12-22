import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createMemoryBackend } from './backends';
import type { ConsentState } from './types';
import { createCookieManager } from './manager';

const decided = (overrides: Record<string, 0 | 1> = {}) =>
  encodeURIComponent(
    JSON.stringify({
      v: '1',
      t: Date.now(),
      x: Date.now() + 1e9,
      s: 'test',
      f: 0,
      a: 0,
      m: 0,
      ...overrides,
    }),
  );

describe('createCookieManager: writes', () => {
  it('writes real cookies with path=/ and verifies them', () => {
    const m = createCookieManager();
    expect(m.storage).toBe('cookies');
    expect(m.set('greeting', 'hello world')).toEqual({ ok: true });
    expect(document.cookie).toContain('greeting=hello%20world');
    expect(m.get('greeting')).toBe('hello world');
    expect(m.getInfo('greeting')).toMatchObject({
      managed: true,
      path: '/',
      sameSite: 'Lax',
      secure: true,
      category: 'essential',
    });
  });

  it('refuses invalid input instead of writing it', () => {
    const m = createCookieManager();
    expect(m.set('bad name', 'v')).toMatchObject({ ok: false, reason: 'invalid-name' });
    expect(m.set('a', 'v', { httpOnly: true } as never)).toMatchObject({
      ok: false,
      reason: 'httponly-from-js',
    });
    expect(m.set('big', 'x'.repeat(5000))).toMatchObject({ ok: false, reason: 'too-large' });
    expect(document.cookie).toBe('');
  });

  it('detects when the browser silently rejects a write', () => {
    const m = createCookieManager();
    // jsdom (tough-cookie) rejects a Domain that doesn't cover the host; bypass our own check to prove the read-back works.
    const result = m.set('x', '1', { domain: 'example.com' });
    expect(result.ok).toBe(true);
    vi.spyOn(Document.prototype, 'cookie', 'set').mockImplementation(() => undefined);
    expect(m.set('y', '1')).toMatchObject({ ok: false, reason: 'rejected-by-browser' });
    expect(m.has('y')).toBe(false);
  });

  it('remembers attributes, so update keeps expiry and remove uses the right path', () => {
    history.pushState({}, '', '/settings/profile');
    onTestFinished(() => {
      history.pushState({}, '', '/');
    });
    const m = createCookieManager();
    m.set('scoped', 'a', { path: '/settings', maxAge: 3600 });
    const expiresAt = m.getInfo('scoped')?.expiresAt;
    expect(expiresAt).toBeGreaterThan(Date.now());

    expect(m.update('scoped', 'b')).toEqual({ ok: true });
    const info = m.getInfo('scoped');
    expect(info?.value).toBe('b');
    expect(info?.path).toBe('/settings');
    expect(Math.abs((info?.expiresAt ?? 0) - (expiresAt ?? 0))).toBeLessThan(1500);

    expect(m.remove('scoped')).toEqual({ ok: true });
    expect(m.has('scoped')).toBe(false);
  });

  it('removes cookies it did not write by trying every reachable path and domain', () => {
    document.cookie = '_ga=GA1.2.3; Path=/; Domain=example.com';
    const m = createCookieManager();
    expect(m.getInfo('_ga')).toMatchObject({
      managed: false,
      category: 'analytics',
      vendor: 'Google Analytics',
    });
    expect(m.remove('_ga')).toEqual({ ok: true });
    expect(document.cookie).not.toContain('_ga');
  });

  it('accepts writes for another path without pretending they are readable here', () => {
    const m = createCookieManager();
    expect(m.validate('x', '1', { path: '/admin' })).toEqual([
      expect.objectContaining({ severity: 'warning', field: 'path' }),
    ]);
    expect(m.set('x', '1', { path: '/admin' })).toEqual({ ok: true, verified: false });
    expect(m.has('x')).toBe(false);
  });

  it('treats maxAge <= 0 as a delete', () => {
    const m = createCookieManager();
    m.set('a', '1');
    expect(m.set('a', '1', { maxAge: 0 })).toEqual({ ok: true });
    expect(m.has('a')).toBe(false);
  });

  it('batches notifications and stays consistent when the callback throws', () => {
    const m = createCookieManager();
    const listener = vi.fn();
    m.subscribe(listener);
    const results = m.setMany({ a: '1', b: '2', c: '3' });
    expect(Object.values(results).every((r) => r.ok)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    expect(() =>
      m.batch(() => {
        m.set('d', '4');
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(listener).toHaveBeenCalledTimes(2);
    m.set('e', '5'); // not stuck in batch mode
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('clear() removes everything except the consent record', () => {
    const m = createCookieManager();
    m.acceptAll();
    m.setMany({ a: '1', b: '2' });
    m.clear();
    expect(Object.keys(m.getAll())).toEqual(['rcm_consent']);
  });

  it('keeps state snapshots immutable and only changes identity on change', () => {
    const m = createCookieManager();
    const before = m.getState();
    m.refresh();
    expect(m.getState()).toBe(before);
    m.set('a', '1');
    expect(m.getState()).not.toBe(before);
    expect(before.cookies).toEqual({});
  });
});

describe('createCookieManager: consent', () => {
  it('starts pending and refuses non-essential writes', () => {
    const m = createCookieManager();
    expect(m.getConsent().status).toBe('pending');
    expect(m.set('analytics_x', '1', { category: 'analytics' })).toMatchObject({
      ok: false,
      reason: 'no-consent',
    });
    expect(m.set('session', '1')).toEqual({ ok: true });
  });

  it('stores a server-readable consent record and purges revoked categories, including vendor cookies', () => {
    const onChange = vi.fn<(next: ConsentState) => void>();
    const m = createCookieManager({ consent: { version: '2026-11', onChange } });
    m.setConsent({ analytics: true, functional: true }, 'settings');
    expect(m.getConsent()).toMatchObject({
      status: 'decided',
      source: 'settings',
      version: '2026-11',
    });
    expect(m.set('stats', '1', { category: 'analytics' })).toEqual({ ok: true });
    document.cookie = '_gid=GA1; Path=/';
    m.refresh();

    m.setConsent({ analytics: false });
    expect(m.has('stats')).toBe(false);
    expect(m.has('_gid')).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.lastCall?.[0].categories.analytics).toBe(false);

    const record: unknown = JSON.parse(
      decodeURIComponent(/rcm_consent=([^;]+)/.exec(document.cookie)?.[1] ?? ''),
    );
    expect(record).toMatchObject({ v: '2026-11', s: 'api', f: 1, a: 0, m: 0 });
  });

  it('asks again when the policy version changes or the record expires', () => {
    document.cookie = `rcm_consent=${decided({ a: 1 })}; Path=/`;
    expect(createCookieManager().getConsent()).toMatchObject({
      status: 'decided',
      categories: { analytics: true },
    });
    expect(createCookieManager({ consent: { version: '2' } }).getConsent().status).toBe('pending');

    document.cookie = `rcm_consent=${encodeURIComponent(JSON.stringify({ v: '1', t: 1, x: Date.now() - 1, s: 'x', f: 1, a: 1, m: 1 }))}; Path=/`;
    expect(createCookieManager().getConsent().status).toBe('pending');
  });

  it('honors Global Privacy Control', () => {
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true });
    try {
      const locked = createCookieManager();
      locked.acceptAll();
      expect(locked.getConsent()).toMatchObject({ gpc: true, locked: ['marketing'] });
      expect(locked.getConsent().categories).toMatchObject({ analytics: true, marketing: false });
      expect(locked.set('ad', '1', { category: 'marketing' })).toMatchObject({
        reason: 'no-consent',
      });

      const optIn = createCookieManager({ consent: { gpc: 'default' } });
      optIn.acceptAll();
      expect(optIn.getConsent().categories.marketing).toBe(true);
    } finally {
      Reflect.deleteProperty(navigator, 'globalPrivacyControl');
    }
  });

  it('resetConsent forgets the decision', () => {
    const m = createCookieManager();
    m.acceptAll();
    m.resetConsent();
    expect(m.getConsent().status).toBe('pending');
    expect(document.cookie).not.toContain('rcm_consent');
  });
});

describe('createCookieManager: sync', () => {
  it('picks up cookies written by other code and other tabs', async () => {
    const a = createCookieManager();
    const b = createCookieManager();
    const disconnectA = a.connect();
    const disconnectB = b.connect();
    const listener = vi.fn();
    b.subscribe(listener);

    a.set('shared', 'from-a');
    await vi.waitFor(() => {
      expect(b.get('shared')).toBe('from-a');
    });

    document.cookie = 'server_set=1; Path=/';
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => {
      expect(b.get('server_set')).toBe('1');
    });
    expect(listener).toHaveBeenCalled();
    disconnectA();
    disconnectB();
  });

  it('applies consent decided in another tab', async () => {
    const a = createCookieManager();
    const b = createCookieManager();
    const off = [a.connect(), b.connect()];
    a.acceptAll();
    await vi.waitFor(() => {
      expect(b.getConsent().status).toBe('decided');
    });
    off.forEach((f) => {
      f();
    });
  });
});

describe('createCookieManager: budget, export, csrf, fallback', () => {
  it('reports the request-header budget', () => {
    const m = createCookieManager({ headerBudget: 1000 });
    m.set('a', 'x'.repeat(500));
    m.set('b', 'y'.repeat(300));
    const budget = m.getBudget();
    expect(budget.headerBytes).toBe(502 + 302 + 2);
    expect(budget.level).toBe('warn');
    expect(budget.largest[0]?.name).toBe('a');
  });

  it('round-trips export/import and accepts the v1 flat format', () => {
    const m = createCookieManager();
    m.acceptAll();
    m.set('pref', 'dark', { category: 'functional', maxAge: 600 });
    const json = m.exportCookies();
    m.clear();
    expect(m.importCookies(json)).toEqual({ pref: { ok: true } });
    expect(m.getInfo('pref')).toMatchObject({ value: 'dark', category: 'functional' });
    expect(m.importCookies('{"legacy":"1"}')).toEqual({ legacy: { ok: true } });
    expect(m.importCookies('nope')['']?.ok).toBe(false);
  });

  it('generates a __Host- CSRF token on HTTPS', () => {
    const m = createCookieManager();
    const token = m.generateCsrfToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(m.get('__Host-csrf')).toBe(token);
  });

  it('falls back to localStorage when cookies are disabled', () => {
    vi.spyOn(Navigator.prototype, 'cookieEnabled', 'get').mockReturnValue(false);
    try {
      const m = createCookieManager();
      expect(m.storage).toBe('localStorage');
      m.set('a', '1', { maxAge: 60 });
      expect(createCookieManager().get('a')).toBe('1');
      expect(document.cookie).toBe('');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('works with a custom backend', () => {
    const m = createCookieManager({ backend: createMemoryBackend({ seeded: 'yes' }) });
    expect(m.storage).toBe('memory');
    expect(m.get('seeded')).toBe('yes');
  });
});
