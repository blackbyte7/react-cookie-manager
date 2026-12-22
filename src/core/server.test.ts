// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as core from '../core';

describe('the /core entry on a server', () => {
  it('runs without a DOM', () => {
    expect(typeof document).toBe('undefined');
    const manager = core.createCookieManager({
      initialCookies: 'theme=dark; _ga=1',
      consent: { gpcSignal: true },
    });
    expect(manager.storage).toBe('memory');
    expect(manager.get('theme')).toBe('dark');
    expect(manager.getConsent()).toMatchObject({ gpc: true, locked: ['marketing'] });
    expect(manager.set('seen', '1')).toEqual({ ok: true });
    // Rendering happens after this, so the write has to be in the server snapshot.
    expect(manager.getServerState()).toMatchObject({ hydrated: true, cookies: { seen: '1' } });
    // Both are browser features and do nothing here.
    manager.connect()();
    core.connectGoogleConsentMode(manager)();
  });

  it('does not claim to know cookies nobody passed in', () => {
    expect(core.createCookieManager().getServerState().hydrated).toBe(false);
  });
});
