import { describe, expect, it, vi } from 'vitest';
import { decryptValue, encryptValue, generateKey, loadOrCreateDeviceKey } from './crypto';
import { createCookieManager } from './manager';

describe('AES-GCM helpers', () => {
  it('round-trips and produces a cookie-safe payload', async () => {
    const key = await generateKey();
    const payload = await encryptValue(key, 'token', 'sëcret value');
    expect(payload).toMatch(/^rcm1\.[A-Za-z0-9_-]+$/);
    await expect(decryptValue(key, 'token', payload)).resolves.toBe('sëcret value');
  });

  it('uses a fresh IV per encryption', async () => {
    const key = await generateKey();
    expect(await encryptValue(key, 'a', 'x')).not.toBe(await encryptValue(key, 'a', 'x'));
  });

  it('rejects tampering, a different cookie name and a different key', async () => {
    const key = await generateKey();
    const payload = await encryptValue(key, 'token', 'secret');
    const tampered = payload.slice(0, -2) + (payload.endsWith('A') ? 'BB' : 'AA');
    await expect(decryptValue(key, 'token', tampered)).rejects.toThrow();
    await expect(decryptValue(key, 'other', payload)).rejects.toThrow();
    await expect(decryptValue(await generateKey(), 'token', payload)).rejects.toThrow();
  });

  it('persists a non-extractable device key in IndexedDB', async () => {
    const first = await loadOrCreateDeviceKey();
    const second = await loadOrCreateDeviceKey();
    expect(first.persistent).toBe(true);
    expect(first.key.extractable).toBe(false);
    const payload = await encryptValue(first.key, 'n', 'v');
    await expect(decryptValue(second.key, 'n', payload)).resolves.toBe('v');
  });
});

describe('encrypted cookies through the manager', () => {
  it('stores ciphertext, reads plaintext, and decrypts on the next load', async () => {
    const m = createCookieManager({ encryption: true });
    expect(await m.setEncrypted('vault', 'top secret')).toEqual({ ok: true });
    expect(document.cookie).toMatch(/vault=rcm1\./);
    expect(document.cookie).not.toContain('secret');
    expect(m.get('vault')).toBe('top secret');
    expect(m.getInfo('vault')).toMatchObject({ encrypted: true, pending: false });

    const next = createCookieManager({ encryption: true });
    expect(next.getState().ready).toBe(false);
    expect(next.get('vault')).toBeUndefined();
    await next.whenReady();
    expect(next.get('vault')).toBe('top secret');
  });

  it('reports values it cannot decrypt', async () => {
    const onError = vi.fn();
    const key = await generateKey();
    document.cookie = `vault=${await encryptValue(key, 'vault', 'x')}; Path=/`;
    const m = createCookieManager({ encryption: { key: await generateKey() }, onError });
    await m.whenReady();
    expect(m.getInfo('vault')).toMatchObject({ error: 'decrypt-failed', value: undefined });
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'decrypt-failed', cookie: 'vault' }),
    );
  });

  it('is opt-in', async () => {
    const m = createCookieManager();
    expect(await m.setEncrypted('a', 'b')).toMatchObject({
      ok: false,
      reason: 'encryption-unavailable',
    });
  });

  it('refuses to update an encrypted cookie in plaintext', async () => {
    const m = createCookieManager({ encryption: true });
    await m.setEncrypted('vault', 'x');
    expect(m.update('vault', 'y')).toMatchObject({ ok: false, reason: 'invalid-value' });
  });
});
