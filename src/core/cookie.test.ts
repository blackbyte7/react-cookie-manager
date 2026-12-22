import { describe, expect, it } from 'vitest';
import {
  categorizeCookie,
  domainCandidates,
  encodeValue,
  parseCookieHeader,
  serializeCookie,
  validateCookie,
  type ValidationContext,
} from './cookie';

const https: ValidationContext = {
  secureContext: true,
  hostname: 'app.example.com',
  fromScript: true,
};
const http: ValidationContext = {
  secureContext: false,
  hostname: 'app.example.com',
  fromScript: true,
};
const errors = (...args: Parameters<typeof validateCookie>) =>
  validateCookie(...args)
    .filter((i) => i.severity === 'error')
    .map((i) => i.reason);

describe('parseCookieHeader', () => {
  it('parses, decodes, keeps "=" in values and lets the first occurrence win', () => {
    expect(parseCookieHeader('a=1; b=x%20y; c=k=v; a=2; d="quoted"; broken; =nameless')).toEqual({
      a: '1',
      b: 'x y',
      c: 'k=v',
      d: 'quoted',
    });
  });
  it('tolerates malformed escapes and empty input', () => {
    expect(parseCookieHeader('a=%E0%A4%A')).toEqual({ a: '%E0%A4%A' });
    expect(parseCookieHeader(undefined)).toEqual({});
  });
});

describe('encodeValue', () => {
  it('keeps JSON compact but escapes separators', () => {
    expect(encodeValue('{"a":1,"b":"x;y"}')).toBe('{%22a%22:1%2C%22b%22:%22x%3By%22}');
    expect(decodeURIComponent(encodeValue('ä €; ,'))).toBe('ä €; ,');
  });
});

describe('validateCookie', () => {
  it('rejects attribute injection through the name and attributes', () => {
    expect(errors('x=1; domain=.evil.com', 'v', {}, https)).toContain('invalid-name');
    expect(errors('ok', 'v', { path: '/; domain=evil.com' }, https)).toContain('invalid-attribute');
    expect(errors('ok', 'v', { domain: 'evil.com; secure' }, https)).toContain('invalid-attribute');
  });
  it('rejects HttpOnly from scripts and domains the page cannot set', () => {
    expect(errors('a', 'v', { httpOnly: true }, https)).toEqual(['httponly-from-js']);
    expect(errors('a', 'v', { domain: 'other.com' }, https)).toEqual(['invalid-attribute']);
    expect(errors('a', 'v', { domain: 'example.com' }, https)).toEqual([]);
  });
  it('enforces SameSite=None, Partitioned and Secure rules', () => {
    expect(errors('a', 'v', { sameSite: 'none', secure: false }, https)).toEqual([
      'samesite-none-requires-secure',
    ]);
    expect(errors('a', 'v', { partitioned: true }, http)).toEqual(['partitioned-requires-secure']);
    expect(errors('a', 'v', { secure: true }, http)).toEqual(['secure-requires-https']);
  });
  it('enforces cookie prefixes, case-insensitively', () => {
    expect(errors('__Host-id', 'v', { domain: 'example.com' }, https)).toContain(
      'prefix-violation',
    );
    expect(errors('__host-id', 'v', { path: '/app' }, https)).toContain('prefix-violation');
    expect(errors('__Host-id', 'v', {}, https)).toEqual([]);
    expect(errors('__Secure-id', 'v', {}, http)).toContain('prefix-violation');
    // localhost is a secure context, but Secure isn't on by default there
    const localhost = { ...https, defaultSecure: false };
    expect(errors('__Host-id', 'v', {}, localhost)).toContain('prefix-violation');
    expect(errors('__Host-id', 'v', { secure: true }, localhost)).toEqual([]);
  });
  it('measures size in encoded UTF-8 bytes', () => {
    // name + value, without the "="
    expect(errors('a', 'x'.repeat(4095), {}, https)).toEqual([]);
    expect(errors('a', 'x'.repeat(4096), {}, https)).toEqual(['too-large']);
    // "€" is 3 bytes, 9 once percent-encoded
    expect(errors('a', '€'.repeat(456), {}, https)).toEqual(['too-large']);
  });
  it('warns about lifetimes over 400 days', () => {
    const issues = validateCookie('a', 'v', { maxAge: 500 * 86400 }, https);
    expect(issues).toEqual([expect.objectContaining({ severity: 'warning', field: 'maxAge' })]);
  });
});

describe('serializeCookie', () => {
  it('builds a header with sane defaults', () => {
    expect(serializeCookie('a', 'b c')).toBe('a=b%20c; Path=/; SameSite=Lax');
  });
  it('supports server-only attributes', () => {
    expect(
      serializeCookie('sid', 'x', {
        maxAge: 60,
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        partitioned: true,
      }),
    ).toBe('sid=x; Max-Age=60; Path=/; SameSite=Strict; Secure; Partitioned; HttpOnly');
  });
});

describe('categorizeCookie', () => {
  it('knows common vendors and category_ prefixes', () => {
    expect(categorizeCookie('_ga')).toBe('analytics');
    expect(categorizeCookie('_ga_ABC123')).toBe('analytics');
    expect(categorizeCookie('_fbp')).toBe('marketing');
    expect(categorizeCookie('functional_theme')).toBe('functional');
    expect(categorizeCookie('session')).toBeUndefined();
  });
});

describe('domainCandidates', () => {
  it('lists the host and its parents, except the public suffix', () => {
    expect(domainCandidates('a.b.example.com')).toEqual([
      'a.b.example.com',
      'b.example.com',
      'example.com',
    ]);
    expect(domainCandidates('localhost')).toEqual(['localhost']);
    expect(domainCandidates('127.0.0.1')).toEqual(['127.0.0.1']);
  });
});
