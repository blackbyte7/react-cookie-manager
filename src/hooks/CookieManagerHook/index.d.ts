import * as React from 'react';

export type CookieCategory = 'essential' | 'functional' | 'analytics' | 'marketing';

export type SameSiteOption = 'Strict' | 'Lax' | 'None' | 'strict' | 'lax' | 'none';

export type StorageMechanism = 'cookies' | 'localStorage' | 'memory';

export interface CookieOptions {
    maxAge?: number;
    expires?: string | Date;
    path?: string;
    domain?: string;
    secure?: boolean;
    httpOnly?: boolean;
    sameSite?: SameSiteOption;
    category?: CookieCategory | string;
}

export interface CookieConsent {
    essential: boolean;
    functional: boolean;
    analytics: boolean;
    marketing: boolean;

    [key: string]: boolean;
}

export interface CookieSizeStatus {
    atRisk: boolean;
    percentUsed: number;
    totalBytes: number;
}

export interface CookieProviderProps {
    children: React.ReactNode;
    cookies?: Record<string, string>;
    environment?: 'browser' | 'server';
    useLocalStorageFallback?: boolean;
    initTimeout?: number;
    enableEncryption?: boolean;
    encryptionKey?: string;
}

export interface CookieContextValue {
    cookies: Record<string, string>;
    getCookie: (name: string) => string | undefined;
    setCookie: (name: string, value: string, options?: CookieOptions) => boolean;
    deleteCookie: (name: string, options?: CookieOptions) => boolean;
    getAllCookies: (() => Record<string, string>) & Record<string, string>;
    clearAllCookies: () => boolean;
    hasCookie: (name: string) => boolean;
    updateCookie: (name: string, value: string, options?: CookieOptions) => boolean;
    filterCookies: (predicate: (name: string, value: string) => boolean) => Record<string, string>;
    serializeCookies: () => string;
    deserializeCookies: (serializedCookies: string) => boolean;
    cookieNames: string[];
    cookieValues: string[];
    cookieEntries: Array<[string, string]>;
    cookieCount: number;
    hasCookieValue: (value: string) => boolean;
    getCookiesByPattern: (pattern: RegExp) => Record<string, string>;
    setMultipleCookies: (cookieMap: Record<string, string>, options?: CookieOptions) => boolean;
    deleteMultipleCookies: (names: string[], options?: CookieOptions) => boolean;
    setConsentForCategory: (category: CookieCategory | string, consent: boolean) => boolean;
    cookieConsent: CookieConsent;
    isInitialized: boolean;
    COOKIE_CATEGORIES: {
        readonly ESSENTIAL: 'essential';
        readonly FUNCTIONAL: 'functional';
        readonly ANALYTICS: 'analytics';
        readonly MARKETING: 'marketing';
    };
    getCookieSize: (name: string) => number;
    getTotalCookieSize: () => number;
    getCookieSizeStatus: () => CookieSizeStatus;
    startBatch: () => void;
    endBatch: () => boolean;
    generateCSRFToken: () => string;
    storageMechanism: StorageMechanism;
}

export const COOKIE_CATEGORIES: {
    readonly ESSENTIAL: 'essential';
    readonly FUNCTIONAL: 'functional';
    readonly ANALYTICS: 'analytics';
    readonly MARKETING: 'marketing';
};

export const COOKIE_MAX_SIZE: number;
export const COOKIE_MAX_TOTAL_SIZE: number;

export function parseCookies(
    cookieString: string,
    initialCookies?: Record<string, string>
): Record<string, string>;

export const CookieProvider: React.FC<CookieProviderProps>;

export function useCookies(): CookieContextValue;

export function useCookie(
    name: string
): [
        string | undefined,
    (newValue: string, options?: CookieOptions) => boolean,
    (options?: CookieOptions) => boolean
];