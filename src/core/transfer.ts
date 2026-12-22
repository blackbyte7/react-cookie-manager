import { normalizeSameSite } from './cookie';
import {
  COOKIE_CATEGORIES,
  type CookieCategory,
  type CookieInfo,
  type CookieOptions,
} from './types';

export interface ImportEntry {
  name: string;
  value: string;
  options: CookieOptions;
}

/** JSON snapshot of plain (non-encrypted, non-internal) cookies, with categories and attributes. */
export const serializeExport = (list: readonly CookieInfo[]): string =>
  JSON.stringify(
    {
      format: 'react-cookie-manager',
      version: 2,
      exportedAt: new Date().toISOString(),
      cookies: list
        .filter((c) => !c.internal && !c.encrypted && c.value !== undefined)
        .map((c) => ({
          name: c.name,
          value: c.value,
          category: c.category === 'unclassified' ? undefined : c.category,
          expiresAt: c.expiresAt,
          path: c.path,
          domain: c.domain,
          sameSite: c.sameSite,
          secure: c.secure,
          partitioned: c.partitioned,
        })),
    },
    null,
    2,
  );

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCategory = (value: unknown): value is CookieCategory =>
  (Object.values(COOKIE_CATEGORIES) as unknown[]).includes(value);

/**
 * Read an export, or a flat `{ name: value }` object (v1 format). The file can come from anywhere,
 * so a field with the wrong type is ignored rather than trusted. Returns an error message if the
 * file as a whole makes no sense.
 */
export function parseImport(json: string): ImportEntry[] | string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return 'Not valid JSON.';
  }
  if (!isObject(parsed)) return 'Expected an object.';

  if (!Array.isArray(parsed.cookies)) {
    return Object.entries(parsed).flatMap(([name, value]) =>
      typeof value === 'string' ? [{ name, value, options: {} }] : [],
    );
  }
  return parsed.cookies.flatMap((c: unknown) => {
    if (!isObject(c) || typeof c.name !== 'string' || typeof c.value !== 'string') return [];
    const options: CookieOptions = {};
    // Without a category, the manager infers one from the name, so consent still applies.
    if (isCategory(c.category)) options.category = c.category;
    if (typeof c.expiresAt === 'number') options.expires = c.expiresAt;
    if (typeof c.path === 'string') options.path = c.path;
    if (typeof c.domain === 'string') options.domain = c.domain;
    if (typeof c.sameSite === 'string') {
      const sameSite = normalizeSameSite(c.sameSite);
      if (sameSite) options.sameSite = sameSite;
    }
    if (typeof c.secure === 'boolean') options.secure = c.secure;
    if (typeof c.partitioned === 'boolean') options.partitioned = c.partitioned;
    return [{ name: c.name, value: c.value, options }];
  });
}
