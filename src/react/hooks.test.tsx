import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  type ConsentState,
  ConsentGate,
  CookieProvider,
  createCookieManager,
  toGoogleConsentMode,
  useConsent,
  useCookie,
  useCookieBudget,
  useCookies,
  useEncryptedCookie,
} from '../index';

const wrapper = ({ children }: { children: ReactNode }) => (
  <CookieProvider>{children}</CookieProvider>
);

describe('useCookie', () => {
  it('reads, writes and removes a single cookie', () => {
    const { result } = renderHook(() => useCookie('name'), { wrapper });
    expect(result.current[0]).toBeUndefined();
    act(() => {
      expect(result.current[1]('Ada')).toEqual({ ok: true });
    });
    expect(result.current[0]).toBe('Ada');
    act(() => {
      result.current[2]();
    });
    expect(result.current[0]).toBeUndefined();
  });

  it('only re-renders when its own cookie changes', () => {
    const manager = createCookieManager();
    const renders = vi.fn();
    function Watcher() {
      const [value] = useCookie('watched');
      renders(value);
      return null;
    }
    render(
      <CookieProvider manager={manager}>
        <Watcher />
      </CookieProvider>,
    );
    const before = renders.mock.calls.length;
    act(() => {
      manager.set('other', '1');
    });
    expect(renders.mock.calls.length).toBe(before);
    act(() => {
      manager.set('watched', '1');
    });
    expect(renders.mock.calls.length).toBe(before + 1);
  });

  it('stores typed JSON validated by a Standard Schema', () => {
    const Prefs = z.object({ lang: z.enum(['en', 'de']), compact: z.boolean() });
    const onInvalid = vi.fn();
    document.cookie = `prefs=${encodeURIComponent('{"lang":"fr"}')}; Path=/`;
    const { result } = renderHook(
      () =>
        useCookie('prefs', {
          schema: Prefs,
          defaultValue: { lang: 'en', compact: false },
          onInvalid,
        }),
      { wrapper },
    );
    expect(result.current[0]).toEqual({ lang: 'en', compact: false });
    expect(onInvalid).toHaveBeenCalled();

    act(() => {
      result.current[1]((prev) => ({ ...(prev ?? { lang: 'en', compact: false }), compact: true }));
    });
    expect(result.current[0]).toEqual({ lang: 'en', compact: true });
    const first = result.current[0];

    act(() => {
      expect(result.current[1]({ lang: 'xx', compact: true } as never)).toMatchObject({
        ok: false,
        reason: 'invalid-value',
      });
    });
    expect(result.current[0]).toBe(first); // stable identity while the raw value is unchanged
  });

  it('applies hook-level cookie options and refuses writes without consent', () => {
    const { result } = renderHook(() => useCookie('theme', { category: 'functional' }), {
      wrapper,
    });
    act(() => {
      expect(result.current[1]('dark')).toMatchObject({ ok: false, reason: 'no-consent' });
    });
  });
});

describe('useEncryptedCookie', () => {
  it('encrypts at rest and exposes plaintext', async () => {
    const { result } = renderHook(
      () => useEncryptedCookie<{ token: string }>('session_blob', { json: true }),
      {
        wrapper: ({ children }) => <CookieProvider encryption>{children}</CookieProvider>,
      },
    );
    await act(async () => {
      expect(await result.current[1]({ token: 'abc' })).toEqual({ ok: true });
    });
    expect(result.current[0]).toEqual({ token: 'abc' });
    expect(document.cookie).toMatch(/session_blob=rcm1\./);
  });
});

describe('useCookies', () => {
  it('exposes all cookies and methods', () => {
    const { result } = renderHook(() => useCookies(), { wrapper });
    act(() => {
      result.current.setMany({ a: '1', b: '2' });
    });
    expect(result.current.cookies).toEqual({ a: '1', b: '2' });
    expect(result.current.count).toBe(2);
    expect(result.current.storage).toBe('cookies');
  });

  it('throws a helpful error outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useCookies())).toThrow(/inside <CookieProvider>/);
  });
});

describe('consent UI', () => {
  function Banner() {
    const consent = useConsent();
    if (consent.status === 'decided') return <p>decided</p>;
    return (
      <div>
        <button
          onClick={() => {
            consent.acceptAll();
          }}
        >
          Accept all
        </button>
        <button
          onClick={() => {
            consent.rejectAll();
          }}
        >
          Reject all
        </button>
      </div>
    );
  }

  it('drives a banner and gates content', async () => {
    const onChange = vi.fn<(next: ConsentState) => void>();
    render(
      <CookieProvider consent={{ onChange }}>
        <Banner />
        <ConsentGate category="analytics" fallback={<span>analytics off</span>}>
          <span>analytics on</span>
        </ConsentGate>
      </CookieProvider>,
    );
    expect(screen.getByText('analytics off')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Accept all' }));
    expect(screen.getByText('decided')).toBeInTheDocument();
    expect(screen.getByText('analytics on')).toBeInTheDocument();
    expect(toGoogleConsentMode(onChange.mock.lastCall![0])).toMatchObject({
      analytics_storage: 'granted',
      ad_storage: 'granted',
    });
  });
});

describe('useCookieBudget', () => {
  it('updates as cookies change', () => {
    const { result } = renderHook(() => ({ budget: useCookieBudget(), cookies: useCookies() }), {
      wrapper,
    });
    expect(result.current.budget.headerBytes).toBe(0);
    act(() => {
      result.current.cookies.set('a', 'xyz');
    });
    expect(result.current.budget.headerBytes).toBe(5);
  });
});

describe('server rendering', () => {
  it('renders with request cookies and no DOM', () => {
    function Greeting() {
      const [name] = useCookie('name');
      const { status } = useConsent();
      return (
        <p>
          {name ?? 'stranger'} / {status}
        </p>
      );
    }
    const manager = createCookieManager({
      initialCookies: 'name=Grace; rcm_consent=garbage',
      backend: undefined,
    });
    const html = renderToString(
      <CookieProvider manager={manager}>
        <Greeting />
      </CookieProvider>,
    );
    expect(html).toContain('Grace');
    expect(html).toContain('pending');
  });
});
