import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createMemoryBackend } from './backends';
import { parseCookieHeader, parseCookieJar, validateCookie } from './cookie';
import { encryptValue, generateKey } from './crypto';
import { connectGoogleConsentMode, type Gtag } from './google-consent';
import { createCookieManager } from './manager';
import type { ConsentViolation } from './types';

const goTo = (path: string) => {
  history.pushState({}, '', path);
  onTestFinished(() => {
    history.pushState({}, '', '/');
  });
};
/** Every string assigned to `document.cookie`, still applied to the real jar. */
const spyOnCookieWrites = () => {
  const set = vi.spyOn(Document.prototype, 'cookie', 'set');
  return () => set.mock.calls.map(([value]) => value);
};
const setGpc = (value: boolean) => {
  Object.defineProperty(navigator, 'globalPrivacyControl', { value, configurable: true });
  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  });
};

describe('consent cannot be bypassed', () => {
  it('infers the category when none is given', () => {
    const m = createCookieManager({
      categorize: (name) => (name === 'exp_bucket' ? 'analytics' : undefined),
    });
    for (const name of ['_ga', 'marketing_id', 'exp_bucket'])
      expect(m.set(name, '1')).toMatchObject({ ok: false, reason: 'no-consent' });
    expect(m.importCookies('{"_ga":"1","cart":"2"}')).toMatchObject({
      _ga: { reason: 'no-consent' },
      cart: { ok: true },
    });
    expect(document.cookie).toBe('cart=2');
  });

  it('warns when a known tracker is declared essential', () => {
    expect(createCookieManager().validate('_ga', '1', { category: 'essential' })).toEqual([
      expect.objectContaining({ severity: 'warning', field: 'category' }),
    ]);
  });

  it('purges cookies another tab wrote', () => {
    const a = createCookieManager();
    a.acceptAll();
    const b = createCookieManager();
    a.set('from_a', '1', { category: 'analytics' });
    b.set('from_b', '1', { category: 'analytics' }); // used to erase what we knew about from_a
    b.refresh();
    expect(b.getInfo('from_a')).toMatchObject({ managed: true, category: 'analytics' });
    b.rejectAll();
    expect(document.cookie).not.toContain('from_');
  });

  it('purges cookies on paths this page cannot read', () => {
    const m = createCookieManager();
    m.acceptAll();
    expect(m.set('area', '1', { path: '/settings', category: 'analytics' })).toEqual({
      ok: true,
      verified: false,
    });
    m.refresh();
    m.rejectAll();
    goTo('/settings/profile');
    expect(document.cookie).not.toContain('area');
  });

  it('removes cookies scripts set against the decision, and reports them once', () => {
    const onViolation = vi.fn<(v: ConsentViolation) => void>();
    const m = createCookieManager({ consent: { onViolation } });
    document.cookie = '_fbp=1; Path=/';
    m.refresh();
    expect(onViolation).toHaveBeenLastCalledWith({
      name: '_fbp',
      category: 'marketing',
      vendor: 'Meta Pixel',
      removed: false, // no decision yet: report only
    });
    expect(m.has('_fbp')).toBe(true);

    m.rejectAll();
    expect(m.has('_fbp')).toBe(false);
    document.cookie = '_ga=1; Path=/';
    m.refresh();
    expect(m.has('_ga')).toBe(false);
    expect(onViolation).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: '_ga', removed: true }),
    );
    document.cookie = '_ga=2; Path=/';
    m.refresh();
    expect(m.has('_ga')).toBe(false);
    expect(onViolation).toHaveBeenCalledTimes(2);
  });

  it('does not swallow foreign changes when writing at the same moment', () => {
    const onViolation = vi.fn();
    const a = createCookieManager();
    a.acceptAll();
    const b = createCookieManager({ consent: { onViolation } });
    a.rejectAll();
    b.set('cart', '1'); // re-reads the jar, which now holds the other tab's decision
    b.refresh();
    expect(b.hasConsent('analytics')).toBe(false);

    document.cookie = '_ga=1; Path=/';
    b.remove('cart');
    b.refresh();
    expect(b.has('_ga')).toBe(false);
    expect(onViolation).toHaveBeenCalledTimes(1);
  });

  it('leaves unwanted cookies alone when purging is off', () => {
    const m = createCookieManager({ consent: { purgeOnRevoke: false } });
    m.rejectAll();
    document.cookie = '_ga=1; Path=/';
    m.refresh();
    expect(m.has('_ga')).toBe(true);
  });

  it('protects the consent record and says when it cannot be stored', async () => {
    const onError = vi.fn();
    const m = createCookieManager({ encryption: true, onError });
    expect(await m.setEncrypted('rcm_consent', 'x')).toMatchObject({ reason: 'invalid-name' });

    vi.spyOn(Document.prototype, 'cookie', 'set').mockImplementation(() => undefined);
    expect(m.acceptAll()).toMatchObject({ ok: false, reason: 'rejected-by-browser' });
    expect(m.hasConsent('analytics')).toBe(true); // still applies to this visit
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'storage-error' }));
  });

  it('shows the new state inside onChange and survives a throwing callback', () => {
    const onError = vi.fn();
    const seen: string[] = [];
    const m = createCookieManager({
      onError,
      consent: {
        onChange: () => {
          seen.push(m.getState().consent.status);
          throw new Error('boom');
        },
      },
    });
    m.acceptAll();
    expect(seen).toEqual(['decided']);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'callback-failed' }));
  });

  it('ignores a click event passed as the source', () => {
    const m = createCookieManager();
    m.acceptAll(new MouseEvent('click') as never);
    expect(m.getConsent().source).toBe('banner');
  });
});

describe('connectGoogleConsentMode', () => {
  it('sends the default, the stored decision, then changes', () => {
    createCookieManager().setConsent({ analytics: true });
    const gtag = vi.fn<Gtag>();
    const m = createCookieManager(); // the next page load
    const stop = connectGoogleConsentMode(m, { gtag });
    expect(gtag.mock.calls.map(([, action, p]) => [action, p.analytics_storage])).toEqual([
      ['default', 'denied'],
      ['update', 'granted'],
    ]);
    m.set('unrelated', '1');
    expect(gtag).toHaveBeenCalledTimes(2);
    m.rejectAll();
    expect(gtag.mock.lastCall?.[2].analytics_storage).toBe('denied');
    stop();
    m.acceptAll();
    expect(gtag).toHaveBeenCalledTimes(3);
  });

  it('waits while undecided and pushes an arguments object to dataLayer', () => {
    const w = window as unknown as { dataLayer?: unknown[] };
    onTestFinished(() => {
      delete w.dataLayer;
    });
    connectGoogleConsentMode(createCookieManager());
    expect(w.dataLayer).toHaveLength(1);
    expect(Object.prototype.toString.call(w.dataLayer?.[0])).toBe('[object Arguments]');
  });
});

describe('writes and deletes', () => {
  it('reads its own writes inside a batch', () => {
    const m = createCookieManager();
    const listener = vi.fn();
    m.subscribe(listener);
    m.batch(() => {
      m.set('n', '1');
      m.set('n', String(Number(m.get('n')) + 1));
      expect(m.getAll()).toEqual({ n: '2' });
      expect(listener).not.toHaveBeenCalled();
    });
    expect(m.get('n')).toBe('2');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('treats names from Object.prototype as ordinary names', () => {
    const m = createCookieManager();
    expect(m.get('constructor')).toBeUndefined();
    expect(m.has('toString')).toBe(false);
    m.set('__proto__', 'x');
    expect(m.get('__proto__')).toBe('x');
    expect(parseCookieHeader('__proto__=1; constructor=2').__proto__).toBe('1');
  });

  it('returns a reason for values that cannot be encoded', () => {
    const m = createCookieManager();
    expect(m.set('a', '😀'.slice(0, 1))).toMatchObject({ ok: false, reason: 'invalid-value' });
    expect(m.set('a', '😀')).toEqual({ ok: true });
  });

  it('knows the server-only prefixes', () => {
    const script = { secureContext: true, fromScript: true };
    const server = { secureContext: true, fromScript: false };
    for (const name of ['__Http-sid', '__Host-Http-sid']) {
      expect(validateCookie(name, 'x', {}, script)[0]?.reason).toBe('httponly-from-js');
      expect(validateCookie(name, 'x', {}, server)[0]?.reason).toBe('prefix-violation');
      expect(validateCookie(name, 'x', { httpOnly: true }, server)).toEqual([]);
    }
  });

  it('ignores malformed fields in imported files', () => {
    const m = createCookieManager();
    const cookies = [
      { name: 'a', value: '1', sameSite: 5, path: {}, expiresAt: 'soon', category: 'nope' },
      { name: 'b', value: 2 },
      null,
    ];
    expect(m.importCookies(JSON.stringify({ cookies }))).toEqual({ a: { ok: true } });
    expect(m.importCookies('[1]')['']).toMatchObject({ ok: false });
  });

  it('keeps domain and partitioned across export and import', () => {
    const m = createCookieManager();
    m.set('wide', '1', { domain: '.example.com', partitioned: true, secure: true });
    const json = m.exportCookies();
    m.clear();
    m.importCookies(json);
    expect(m.getInfo('wide')).toMatchObject({ domain: 'example.com', partitioned: true });
  });

  it('lets a per-call expires win over a default maxAge', () => {
    const m = createCookieManager({ defaults: { maxAge: 60 } });
    const expires = Date.now() + 86_400_000;
    m.set('a', '1', { expires });
    expect(m.getInfo('a')?.expiresAt).toBe(expires);
    m.update('a', '2');
    expect(m.getInfo('a')?.expiresAt).toBe(expires);
  });

  it('reports the expiry the browser will really use', () => {
    const m = createCookieManager();
    m.set('a', '1', { maxAge: 500 * 86400 });
    expect(m.getInfo('a')?.expiresAt).toBeLessThanOrEqual(Date.now() + 400 * 86_400_000);
  });

  it('deletes partitioned cookies with the Partitioned attribute', () => {
    const m = createCookieManager();
    m.set('chips', '1', { partitioned: true, secure: true });
    const writes = spyOnCookieWrites();
    m.remove('chips');
    expect(writes()[0]).toMatch(/^chips=;.*Secure; Partitioned/);
  });

  it('removes only the named copy when a path is given', () => {
    goTo('/settings/profile');
    const m = createCookieManager();
    m.set('a', 'root');
    m.set('a', 'deep', { path: '/settings' });
    expect(m.getInfo('a')).toMatchObject({ value: 'deep', path: '/settings', duplicates: 1 });
    expect(m.getBudget().duplicated).toEqual(['a']);
    expect(m.remove('a', { path: '/settings' })).toEqual({ ok: true });
    expect(m.getInfo('a')).toMatchObject({ value: 'root', path: '/', duplicates: 0 });
  });

  it('removes every copy by default, also with a trailing slash in the path', () => {
    goTo('/settings/profile');
    document.cookie = 'a=1; Path=/';
    document.cookie = 'a=2; Path=/settings/';
    const m = createCookieManager();
    expect(m.remove('a')).toEqual({ ok: true });
    expect(document.cookie).toBe('');
  });

  it('forgets metadata once the cookie is gone', () => {
    createCookieManager().set('a', '1', { category: 'functional', maxAge: 60 });
    createCookieManager(); // sees the refused category, but keeps it until there is a decision
    document.cookie = 'a=; Path=/; Max-Age=0';
    const m = createCookieManager();
    document.cookie = 'a=from-server; Path=/';
    m.refresh();
    expect(m.getInfo('a')).toMatchObject({ managed: false, category: 'unclassified' });
  });

  it('does not touch shared metadata from a memory-only manager', () => {
    const real = createCookieManager();
    real.set('a', '1');
    createCookieManager({ backend: createMemoryBackend() }).set('b', '1');
    real.refresh();
    expect(real.getInfo('a')?.managed).toBe(true);
    expect(localStorage.getItem('rcm:meta')).not.toContain('"b"');
  });
});

describe('header budget', () => {
  it('measures the bytes that are really sent', () => {
    expect(parseCookieJar('a=1; b=%41%41; a=2')).toMatchObject({
      headerBytes: 18,
      values: { a: '1', b: 'AA' },
    });
    document.cookie = 'over=%41%41%41; Path=/';
    expect(createCookieManager().getBudget().headerBytes).toBe('over=%41%41%41'.length);
  });
});

describe('sync', () => {
  it('notices expiry without any event', () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const m = createCookieManager({ backend: createMemoryBackend() });
    const disconnect = m.connect();
    m.set('short', '1', { maxAge: 5 });
    vi.advanceTimersByTime(4000);
    expect(m.has('short')).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(m.has('short')).toBe(false);
    disconnect();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('encryption', () => {
  it('lets the newest operation win', async () => {
    const m = createCookieManager({ encryption: true });
    const first = m.setEncrypted('vault', 'old');
    const second = m.setEncrypted('vault', 'new');
    expect(await first).toMatchObject({ ok: false, reason: 'superseded' });
    expect(await second).toEqual({ ok: true });
    expect(m.get('vault')).toBe('new');

    const late = m.setEncrypted('vault', 'late');
    m.clear(); // logout
    expect(await late).toMatchObject({ reason: 'superseded' });
    expect(m.has('vault')).toBe(false);
  });

  it('retries after the key failed to load', async () => {
    const onError = vi.fn();
    const key = vi
      .fn<() => Promise<CryptoKey>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(generateKey);
    const m = createCookieManager({ encryption: { key }, onError });
    expect(await m.setEncrypted('a', '1')).toMatchObject({ reason: 'encryption-unavailable' });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'key-unavailable' }));
    expect(await m.setEncrypted('a', '1')).toEqual({ ok: true });
  });

  it('says so when the key will not survive a reload', async () => {
    vi.stubGlobal('indexedDB', undefined);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const onError = vi.fn();
    const m = createCookieManager({ encryption: true, onError });
    await m.setEncrypted('a', '1');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'key-not-persisted' }));
  });
});

describe('hydration snapshot', () => {
  it('contains only what the server knew', async () => {
    setGpc(true);
    document.cookie = 'name=Ada; Path=/';
    document.cookie = `vault=${await encryptValue(await generateKey(), 'vault', 'x')}; Path=/`;
    const m = createCookieManager({ encryption: true });
    m.set('mine', '1');
    expect(m.getServerState()).toMatchObject({
      cookies: {},
      list: [],
      hydrated: false,
      consent: { status: 'pending', gpc: false },
    });
    expect(m.getState()).toMatchObject({ hydrated: true, consent: { gpc: true } });
  });

  it('uses the request cookies and Sec-GPC when given', () => {
    const m = createCookieManager({ initialCookies: 'a=1', consent: { gpcSignal: true } });
    expect(m.getServerState()).toMatchObject({
      cookies: { a: '1' },
      hydrated: true,
      consent: { gpc: true, locked: ['marketing'] },
    });
  });
});
