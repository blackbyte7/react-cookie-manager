import { act, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, expectTypeOf, it, onTestFinished, vi } from 'vitest';
import { render, renderHook } from '@testing-library/react';
import { z } from 'zod';
import {
  CookieProvider,
  type CookieManager,
  createCookieManager,
  useConsent,
  useCookie,
  useCookieList,
} from '../index';

function Page() {
  const [name] = useCookie('name');
  const { hydrated, status } = useConsent();
  const list = useCookieList();
  return (
    <p>
      {name ?? 'stranger'}, {list.length}, {hydrated ? status : 'unknown'}
    </p>
  );
}

describe('hydration', () => {
  it('matches a static page rendered without cookies, then shows the real ones', async () => {
    document.cookie = 'name=Ada; Path=/';
    const server = createCookieManager({ sync: false });
    // Static HTML is rendered from the server snapshot, which knows nothing about this visitor.
    const html = renderToString(
      <CookieProvider manager={server}>
        <Page />
      </CookieProvider>,
    );
    expect(html).toContain('stranger');
    expect(html).toContain('unknown');

    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const onRecoverableError = vi.fn();
    const root = await act(() =>
      hydrateRoot(
        container,
        <CookieProvider>
          <Page />
        </CookieProvider>,
        { onRecoverableError },
      ),
    );
    onTestFinished(() => {
      act(() => {
        root.unmount();
      });
      container.remove();
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(screen.getByText(/Ada, 1, pending/)).toBeInTheDocument();
  });
});

describe('CookieProvider', () => {
  it('follows a changed manager prop', () => {
    const make = (name: string) => {
      const manager = createCookieManager({ sync: false });
      vi.spyOn(manager, 'getState').mockReturnValue({
        ...manager.getState(),
        cookies: { name },
      });
      return manager;
    };
    const ui = (manager?: CookieManager) => (
      <CookieProvider {...(manager && { manager })}>
        <Page />
      </CookieProvider>
    );
    const { rerender } = render(ui(make('first')));
    expect(screen.getByText(/first/)).toBeInTheDocument();
    rerender(ui(make('second')));
    expect(screen.getByText(/second/)).toBeInTheDocument();
    rerender(ui());
    expect(screen.getByText(/stranger/)).toBeInTheDocument();
  });
});

describe('useCookie', () => {
  const wrapper = CookieProvider;

  it('decodes again when the name changes', () => {
    document.cookie = 'a=1; Path=/';
    document.cookie = 'b=1; Path=/';
    const { result, rerender } = renderHook(
      ({ name, factor }) => useCookie<number>(name, { parse: (raw) => Number(raw) * factor }),
      { wrapper, initialProps: { name: 'a', factor: 1 } },
    );
    expect(result.current[0]).toBe(1);
    rerender({ name: 'b', factor: 10 });
    expect(result.current[0]).toBe(10);
  });

  it('calls onInvalid after rendering, not during it', () => {
    document.cookie = 'n=oops; Path=/';
    let rendering = false;
    const calls: boolean[] = [];
    renderHook(
      () => {
        rendering = true;
        useCookie('n', { json: true, defaultValue: 0, onInvalid: () => calls.push(rendering) });
        rendering = false;
      },
      { wrapper },
    );
    expect(calls).toEqual([false]);
  });

  it('has types that match what comes back', () => {
    const schema = z.object({ lang: z.enum(['en', 'de']) });
    renderHook(
      () => {
        expectTypeOf(useCookie('a')[0]).toEqualTypeOf<string | undefined>();
        expectTypeOf(useCookie('a', { defaultValue: 'x' })[0]).toEqualTypeOf<string>();
        expectTypeOf(useCookie('a', { json: true, defaultValue: 5 })[0]).toEqualTypeOf<number>();
        expectTypeOf(useCookie('a', { schema })[0]).toEqualTypeOf<
          z.infer<typeof schema> | undefined
        >();
        expectTypeOf(useCookie('a', { schema, defaultValue: { lang: 'en' } })[0]).toEqualTypeOf<
          z.infer<typeof schema>
        >();
        // @ts-expect-error a number needs json, schema or parse, or it would come back as "5"
        useCookie('a', { defaultValue: 5 });
      },
      { wrapper },
    );
  });
});
