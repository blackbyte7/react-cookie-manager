/**
 * AES-GCM encryption for cookie values, using Web Crypto.
 *
 * Threat model: the key is a non-extractable `CryptoKey` kept in IndexedDB. Scripts running on the
 * page can *use* it while they run (so this doesn't stop an active XSS), but nobody can read the
 * key out. A copied cookie jar, a leaked request log, or a server that only sees the cookie can't
 * decrypt the value. The cookie name is bound as additional authenticated data, so ciphertext can't
 * be moved to another cookie. Tampered values fail to decrypt instead of producing garbage.
 */

/** Prefix that marks an encrypted value. `rcm1.` + base64url(iv ‖ ciphertext ‖ tag). */
export const ENCRYPTED_PREFIX = 'rcm1.';

const DB_NAME = 'react-cookie-manager';
const STORE = 'keys';
const KEY_ID = 'aes-gcm-256/v1';
const IV_BYTES = 12;

export type KeySource = CryptoKey | (() => Promise<CryptoKey>);

export const isEncryptedValue = (value: string): boolean => value.startsWith(ENCRYPTED_PREFIX);

/** Web Crypto's `subtle` only exists in secure contexts (HTTPS, localhost). */
export const cryptoAvailable = (): boolean =>
  typeof (globalThis as { crypto?: { subtle?: unknown } }).crypto?.subtle === 'object';

const toBase64Url = (bytes: Uint8Array): string => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> => {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export async function encryptValue(
  key: CryptoKey,
  name: string,
  plaintext: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(name) },
      key,
      encoder.encode(plaintext),
    ),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return ENCRYPTED_PREFIX + toBase64Url(out);
}

/** Throws if the value was tampered with, belongs to another cookie name, or was encrypted with a different key. */
export async function decryptValue(key: CryptoKey, name: string, payload: string): Promise<string> {
  if (!isEncryptedValue(payload)) throw new Error('Not an encrypted value');
  const bytes = fromBase64Url(payload.slice(ENCRYPTED_PREFIX.length));
  if (bytes.length <= IV_BYTES) throw new Error('Encrypted value is truncated');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES), additionalData: encoder.encode(name) },
    key,
    bytes.slice(IV_BYTES),
  );
  return decoder.decode(plain);
}

export const generateKey = (): Promise<CryptoKey> =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

const openDb = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      resolve(req.result);
    };
    req.onerror = () => {
      reject(req.error ?? new Error('IndexedDB open failed'));
    };
  });

const idbRequest = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => {
      resolve(req.result);
    };
    req.onerror = () => {
      reject(req.error ?? new Error('IndexedDB request failed'));
    };
  });

/**
 * Load the device key from IndexedDB, creating it on first use. If IndexedDB is unavailable (some
 * private modes), falls back to an in-memory key, so encrypted cookies only survive until reload.
 */
export async function loadOrCreateDeviceKey(): Promise<{ key: CryptoKey; persistent: boolean }> {
  if (typeof indexedDB === 'undefined') return { key: await generateKey(), persistent: false };
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    const existing = (await idbRequest(db.transaction(STORE).objectStore(STORE).get(KEY_ID))) as
      CryptoKey | undefined;
    if (existing) return { key: existing, persistent: true };
    const key = await generateKey();
    // `add` (not `put`) so two tabs racing on first use can't overwrite each other's key.
    try {
      await idbRequest(db.transaction(STORE, 'readwrite').objectStore(STORE).add(key, KEY_ID));
      return { key, persistent: true };
    } catch {
      const winner = (await idbRequest(db.transaction(STORE).objectStore(STORE).get(KEY_ID))) as
        CryptoKey | undefined;
      return winner ? { key: winner, persistent: true } : { key, persistent: false };
    }
  } catch {
    return { key: await generateKey(), persistent: false };
  } finally {
    db?.close();
  }
}

export const resolveKey = async (source: KeySource | undefined) =>
  source === undefined
    ? loadOrCreateDeviceKey()
    : { key: typeof source === 'function' ? await source() : source, persistent: true };
