import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from "react";
import CryptoJS from 'crypto-js';

/**
 * @typedef {Object} CookieOptions
 * @property {number} [maxAge] - The maximum age of the cookie in seconds
 * @property {string} [expires] - The expiration date of the cookie
 * @property {string} [path] - The path for the cookie
 * @property {string} [domain] - The domain for the cookie
 * @property {boolean} [secure] - Whether the cookie should only be transmitted over secure protocol as https
 * @property {boolean} [httpOnly] - Whether the cookie should only be transmitted over HTTP(S), not made available to client-side scripts
 * @property {'Strict' | 'Lax' | 'None'} [sameSite] - The SameSite attribute of the cookie
 * @property {string} [category] - The category of the cookie (e.g., 'essential', 'functional', 'analytics', 'marketing')
 */

/**
 * @typedef {Object} CookieConsent
 * @property {boolean} essential - Consent for essential cookies
 * @property {boolean} functional - Consent for functional cookies
 * @property {boolean} analytics - Consent for analytics cookies
 * @property {boolean} marketing - Consent for marketing cookies
 */

/**
 * @typedef {Object} CookieContextValue
 * @property {Object.<string, string>} cookies - All cookies
 * @property {function(string): string | undefined} getCookie - Get a cookie by name
 * @property {function(string, string, CookieOptions): void} setCookie - Set a cookie
 * @property {function(string, CookieOptions): void} deleteCookie - Delete a cookie
 * @property {function(): Object.<string, string>} getAllCookies - Get all cookies
 * @property {function(): void} clearAllCookies - Clear all cookies
 * @property {function(string): boolean} hasCookie - Check if a cookie exists
 * @property {function(string, string, CookieOptions): void} updateCookie - Update a cookie
 * @property {function(function(string, string): boolean): Object.<string, string>} filterCookies - Filter cookies
 * @property {function(): string} serializeCookies - Serialize all cookies
 * @property {function(string): void} deserializeCookies - Deserialize cookies
 * @property {string[]} cookieNames - Names of all cookies
 * @property {string[]} cookieValues - Values of all cookies
 * @property {Array.<[string, string]>} cookieEntries - Entries of all cookies
 * @property {number} cookieCount - Number of cookies
 * @property {function(string): boolean} hasCookieValue - Check if a cookie value exists
 * @property {function(RegExp): Object.<string, string>} getCookiesByPattern - Get cookies by name pattern
 * @property {function(Object.<string, string>, CookieOptions): void} setMultipleCookies - Set multiple cookies
 * @property {function(string[], CookieOptions): void} deleteMultipleCookies - Delete multiple cookies
 * @property {function(string, boolean): void} setConsentForCategory - Set consent for a cookie category
 * @property {CookieConsent} cookieConsent - Current cookie consent
 * @property {Object.<string, string>} COOKIE_CATEGORIES - Cookie categories
 */

const CookieContext = createContext();

const COOKIE_CATEGORIES = {
    ESSENTIAL: 'essential',
    FUNCTIONAL: 'functional',
    ANALYTICS: 'analytics',
    MARKETING: 'marketing'
};

const COOKIE_MAX_SIZE = 4096; // 4KB

const logger = {
    warn: (message) => console.warn(`[CookieManager] ${message}`),
    error: (message) => console.error(`[CookieManager] ${message}`),
    info: (message) => console.info(`[CookieManager] ${message}`)
};

/**
 * Secure key management system
 */
class KeyManagementSystem {
    constructor() {
        this.key = null;
    }

    /**
     * Initialize the key management system
     * @returns {Promise<void>}
     */
    async initialize() {
        // In a real-world scenario, this might involve fetching a key from a secure key management service
        this.key = await this.generateKey();
    }

    /**
     * Generate a secure key
     * @returns {Promise<string>}
     */
    async generateKey() {
        // In a real-world scenario, this would be a more secure key generation process
        return CryptoJS.lib.WordArray.random(256 / 8).toString();
    }

    /**
     * Get the current key
     * @returns {string}
     */
    getKey() {
        if (!this.key) {
            throw new Error("Key management system not initialized");
        }
        return this.key;
    }
}

const keyManagementSystem = new KeyManagementSystem();

/**
 * CookieProvider component for managing cookies
 * @param {Object} props - The component props
 * @param {React.ReactNode} props.children - The child components
 * @param {Object.<string, string>} [props.cookies] - Initial cookies
 * @param {'browser' | 'server'} [props.environment='browser'] - The environment
 * @returns {React.ReactElement} The CookieProvider component
 */
export const CookieProvider = ({children, cookies: initialCookies = {}, environment = "browser"}) => {
    const [cookies, setCookies] = useState(() => {
        try {
            if (environment === "browser" && typeof window !== "undefined") {
                return parseCookies(document.cookie, initialCookies);
            } else {
                return initialCookies;
            }
        } catch (error) {
            logger.error(`Failed to initialize cookies: ${error.message}`);
            return {};
        }
    });

    const [cookieConsent, setCookieConsent] = useState({
        [COOKIE_CATEGORIES.ESSENTIAL]: true,
        [COOKIE_CATEGORIES.FUNCTIONAL]: false,
        [COOKIE_CATEGORIES.ANALYTICS]: false,
        [COOKIE_CATEGORIES.MARKETING]: false
    });

    useEffect(() => {
        const initializeKeyManagement = async () => {
            await keyManagementSystem.initialize();
        };

        initializeKeyManagement();
    }, []);

    useEffect(() => {
        const updateCookies = () => {
            try {
                setCookies((prevCookies) => ({
                    ...prevCookies,
                    ...parseCookies(document.cookie),
                }));
            } catch (error) {
                logger.error(`Failed to update cookies: ${error.message}`);
            }
        };

        const handleStorageEvent = (event) => {
            if (event.key === "cookie_change") {
                updateCookies();
            }
        };

        if (environment === "browser" && typeof window !== "undefined") {
            window.addEventListener("storage", handleStorageEvent);
        }

        return () => {
            if (environment === "browser" && typeof window !== "undefined") {
                window.removeEventListener("storage", handleStorageEvent);
            }
        };
    }, [environment]);

    /**
     * Encrypt a value using AES encryption
     * @param {string} value - The value to encrypt
     * @returns {string} The encrypted value
     */
    const encryptValue = useCallback((value) => {
        try {
            const key = keyManagementSystem.getKey();
            return CryptoJS.AES.encrypt(value, key).toString();
        } catch (error) {
            logger.error(`Failed to encrypt value: ${error.message}`);
            return value;
        }
    }, []);

    /**
     * Decrypt a value using AES decryption
     * @param {string} value - The value to decrypt
     * @returns {string} The decrypted value
     */
    const decryptValue = useCallback((value) => {
        try {
            const key = keyManagementSystem.getKey();
            const bytes = CryptoJS.AES.decrypt(value, key);
            return bytes.toString(CryptoJS.enc.Utf8);
        } catch (error) {
            logger.error(`Failed to decrypt value: ${error.message}`);
            return value;
        }
    }, []);

    /**
     * Get a cookie by name
     * @param {string} name - The name of the cookie
     * @returns {string | undefined} The cookie value or undefined if not found
     */
    const getCookie = useCallback((name) => {
        if (!name) {
            logger.warn("Name is required to get a cookie");
            return undefined;
        }

        const value = cookies[name] ? decodeURIComponent(cookies[name]) : undefined;
        return value ? decryptValue(value) : undefined;
    }, [cookies, decryptValue]);

    /**
     * Set a cookie
     * @param {string} name - The name of the cookie
     * @param {string} value - The value of the cookie
     * @param {CookieOptions} [options] - The options for the cookie
     */
    const setCookie = useCallback((name, value, options = {}) => {
        if (!name || value === undefined) {
            logger.warn("Both name and value are required to set a cookie");
            return;
        }

        const {category = COOKIE_CATEGORIES.ESSENTIAL, ...restOptions} = options;

        if (!cookieConsent[category] && category !== COOKIE_CATEGORIES.ESSENTIAL) {
            logger.warn(`Cannot set cookie "${name}" because consent for category "${category}" has not been given.`);
            return;
        }

        const encodedValue = encodeURIComponent(encryptValue(value));

        if (encodedValue.length > COOKIE_MAX_SIZE) {
            logger.warn(`Cookie "${name}" exceeds the maximum size of 4KB`);
            return;
        }

        let cookieString = `${name}=${encodedValue}`;

        if (restOptions.maxAge) {
            const expires = new Date(Date.now() + restOptions.maxAge * 1000);
            cookieString += `; expires=${expires.toUTCString()}`;
        }

        if (restOptions.expires) {
            cookieString += `; expires=${restOptions.expires}`;
        }

        if (restOptions.path) {
            cookieString += `; path=${restOptions.path}`;
        }

        if (restOptions.domain) {
            cookieString += `; domain=${restOptions.domain}`;
        }

        if (
            restOptions.secure ||
            (environment === "browser" && typeof window !== "undefined" && window.location.protocol === "https:")
        ) {
            cookieString += "; secure";
        }

        if (restOptions.sameSite) {
            cookieString += `; samesite=${restOptions.sameSite}`;
        }

        if (restOptions.httpOnly) {
            cookieString += "; httponly";
        }

        if (environment === "browser" && typeof window !== "undefined") {
            document.cookie = cookieString;
        }

        setCookies((prevCookies) => ({
            ...prevCookies,
            [name]: encodedValue,
        }));

        // Notify other tabs about the cookie change
        if (environment === "browser" && typeof window !== "undefined") {
            localStorage.setItem("cookie_change", Date.now().toString());
        }
    }, [cookieConsent, environment, encryptValue]);

    /**
     * Delete a cookie
     * @param {string} name - The name of the cookie to delete
     * @param {CookieOptions} [options] - The options for the cookie
     */
    const deleteCookie = useCallback((name, options = {}) => {
        if (!name) {
            logger.warn("Name is required to delete a cookie");
            return;
        }

        const deleteOptions = {
            ...options,
            expires: "Thu, 01 Jan 1970 00:00:00 UTC",
        };

        setCookie(name, "", deleteOptions);

        setCookies((prevCookies) => {
            const {[name]: _, ...restCookies} = prevCookies;
            return restCookies;
        });
    }, [setCookie]);

    /**
     * Get all cookies
     * @returns {Object.<string, string>} All cookies
     */
    const getAllCookies = useMemo(() => {
        return Object.entries(cookies).reduce((acc, [key, value]) => {
            acc[key] = decryptValue(decodeURIComponent(value));
            return acc;
        }, {});
    }, [cookies, decryptValue]);

    /**
     * Clear all cookies
     */
    const clearAllCookies = useCallback(() => {
        Object.keys(cookies).forEach((name) => deleteCookie(name));
    }, [cookies, deleteCookie]);

    /**
     * Check if a cookie exists
     * @param {string} name - The name of the cookie
     * @returns {boolean} Whether the cookie exists
     */
    const hasCookie = useCallback((name) => {
        if (!name) {
            logger.warn("Name is required to check if a cookie exists");
            return false;
        }

        return cookies.hasOwnProperty(name);
    }, [cookies]);

    /**
     * Update a cookie
     * @param {string} name - The name of the cookie
     * @param {string} value - The new value of the cookie
     * @param {CookieOptions} [options] - The options for the cookie
     */
    const updateCookie = useCallback((name, value, options = {}) => {
        if (!name || value === undefined) {
            logger.warn("Both name and value are required to update a cookie");
            return;
        }

        setCookie(name, value, options);
    }, [setCookie]);

    /**
     * Filter cookies based on a predicate
     * @param {function(string, string): boolean} predicate - The predicate function
     * @returns {Object.<string, string>} Filtered cookies
     */
    const filterCookies = useCallback((predicate) => {
        if (typeof predicate !== "function") {
            logger.warn("Predicate must be a function");
            return {};
        }

        return Object.entries(cookies).reduce((acc, [key, value]) => {
            if (predicate(key, decryptValue(decodeURIComponent(value)))) {
                acc[key] = decryptValue(decodeURIComponent(value));
            }
            return acc;
        }, {});
    }, [cookies, decryptValue]);

    /**
     * Serialize all cookies
     * @returns {string} Serialized cookies
     */
    const serializeCookies = useCallback(() => {
        return JSON.stringify(getAllCookies);
    }, [getAllCookies]);

    /**
     * Deserialize cookies
     * @param {string} serializedCookies - The serialized cookies
     */
    const deserializeCookies = useCallback((serializedCookies) => {
        if (typeof serializedCookies !== "string") {
            logger.warn("Serialized cookies must be a string");
            return;
        }

        try {
            const parsedCookies = JSON.parse(serializedCookies);
            Object.entries(parsedCookies).forEach(([key, value]) => {
                setCookie(key, value);
            });
        } catch (error) {
            logger.error(`Failed to deserialize cookies: ${error.message}`);
        }
    }, [setCookie]);

    const cookieNames = Object.keys(cookies);
    const cookieValues = Object.values(cookies).map((value) => decryptValue(decodeURIComponent(value)));
    const cookieEntries = Object.entries(cookies).map(([key, value]) => [
        key,
        decryptValue(decodeURIComponent(value)),
    ]);

    const cookieCount = cookieNames.length;

    /**
     * Check if a cookie value exists
     * @param {string} value - The value to check
     * @returns {boolean} Whether the cookie value exists
     */
    const hasCookieValue = useCallback((value) => {
        if (value === undefined) {
            logger.warn("Value is required to check if a cookie exists by value");
            return false;
        }

        return cookieValues.includes(value);
    }, [cookieValues]);

    /**
     * Get cookies by name pattern
     * @param {RegExp} pattern - The pattern to match cookie names
     * @returns {Object.<string, string>} Matched cookies
     */
    const getCookiesByPattern = useCallback((pattern) => {
        if (!(pattern instanceof RegExp)) {
            logger.warn("Pattern must be a regular expression");
            return {};
        }

        return filterCookies((name) => pattern.test(name));
    }, [filterCookies]);

    /**
     * Set multiple cookies
     * @param {Object.<string, string>} cookieMap - The map of cookie names to values
     * @param {CookieOptions} [options] - The options for the cookies
     */
    const setMultipleCookies = useCallback((cookieMap, options = {}) => {
        if (typeof cookieMap !== "object" || cookieMap === null) {
            logger.warn("Cookie map must be an object");
            return;
        }

        Object.entries(cookieMap).forEach(([name, value]) => {
            setCookie(name, value, options);
        });
    }, [setCookie]);

    /**
     * Delete multiple cookies
     * @param {string[]} names - The names of the cookies to delete
     * @param {CookieOptions} [options] - The options for the cookies
     */
    const deleteMultipleCookies = useCallback((names, options = {}) => {
        if (!Array.isArray(names)) {
            logger.warn("Names must be an array");
            return;
        }

        names.forEach((name) => deleteCookie(name, options));
    }, [deleteCookie]);

    /**
     * Set consent for a cookie category
     * @param {string} category - The category to set consent for
     * @param {boolean} consent - Whether consent is given
     */
    const setConsentForCategory = useCallback((category, consent) => {
        if (!Object.values(COOKIE_CATEGORIES).includes(category)) {
            logger.warn(`Invalid cookie category: ${category}`);
            return;
        }

        setCookieConsent((prevConsent) => ({
            ...prevConsent,
            [category]: consent
        }));

        // If consent is revoked, delete all cookies in that category
        if (!consent) {
            Object.entries(cookies).forEach(([name, value]) => {
                if (getCookieCategory(name) === category) {
                    deleteCookie(name);
                }
            });
        }
    }, [cookies, deleteCookie]);

    /**
     * Get the category of a cookie
     * @param {string} name - The name of the cookie
     * @returns {string} The category of the cookie
     */
    const getCookieCategory = useCallback((name) => {
        if (name.startsWith('essential_')) return COOKIE_CATEGORIES.ESSENTIAL;
        if (name.startsWith('functional_')) return COOKIE_CATEGORIES.FUNCTIONAL;
        if (name.startsWith('analytics_')) return COOKIE_CATEGORIES.ANALYTICS;
        if (name.startsWith('marketing_')) return COOKIE_CATEGORIES.MARKETING;
        return COOKIE_CATEGORIES.ESSENTIAL; // Default to essential if unknown
    }, []);

    /**
     * Check cookie expiration
     */
    const checkCookieExpiration = useCallback(() => {
        const now = new Date();
        Object.entries(cookies).forEach(([name, value]) => {
            const expires = getCookieExpiration(name);
            if (expires && expires <= now) {
                logger.info(`Cookie "${name}" has expired`);
                deleteCookie(name);
            } else if (expires && (expires - now) / (1000 * 60 * 60 * 24) <= 7) {
                logger.info(`Cookie "${name}" will expire in less than 7 days`);
            }
        });
    }, [cookies, deleteCookie]);

    /**
     * Get the expiration date of a cookie
     * @param {string} name - The name of the cookie
     * @returns {Date | null} The expiration date of the cookie or null if not set
     */
    const getCookieExpiration = useCallback((name) => {
        const cookieString = document.cookie;
        const cookies = cookieString.split(';');
        for (let cookie of cookies) {
            const [cookieName, cookieValue] = cookie.split('=').map(c => c.trim());
            if (cookieName === name) {
                const parts = cookieValue.split(';');
                for (let part of parts) {
                    if (part.trim().toLowerCase().startsWith('expires=')) {
                        return new Date(part.split('=')[1]);
                    }
                }
            }
        }
        return null; // Cookie doesn't have an expiration date
    }, []);

    // Run cookie expiration check every hour
    useEffect(() => {
        const interval = setInterval(checkCookieExpiration, 3600000);
        return () => clearInterval(interval);
    }, [checkCookieExpiration]);

    const contextValue = useMemo(() => ({
        cookies: getAllCookies,
        getCookie,
        setCookie,
        deleteCookie,
        getAllCookies,
        clearAllCookies,
        hasCookie,
        updateCookie,
        filterCookies,
        serializeCookies,
        deserializeCookies,
        cookieNames,
        cookieValues,
        cookieEntries,
        cookieCount,
        hasCookieValue,
        getCookiesByPattern,
        setMultipleCookies,
        deleteMultipleCookies,
        setConsentForCategory,
        cookieConsent,
        COOKIE_CATEGORIES,
    }), [
        getAllCookies,
        getCookie,
        setCookie,
        deleteCookie,
        clearAllCookies,
        hasCookie,
        updateCookie,
        filterCookies,
        serializeCookies,
        deserializeCookies,
        cookieNames,
        cookieValues,
        cookieEntries,
        cookieCount,
        hasCookieValue,
        getCookiesByPattern,
        setMultipleCookies,
        deleteMultipleCookies,
        setConsentForCategory,
        cookieConsent,
    ]);

    return (
        <CookieContext.Provider value={contextValue}>
            {children}
        </CookieContext.Provider>
    );
};

/**
 * Hook to use the cookie context
 * @returns {CookieContextValue} The cookie context value
 * @throws {Error} If used outside of CookieProvider
 */
export const useCookies = () => {
    const context = useContext(CookieContext);
    if (!context) {
        throw new Error("useCookies must be used within a CookieProvider");
    }
    return context;
};

/**
 * Hook to use a single cookie
 * @param {string} name - The name of the cookie
 * @returns {[string | undefined, function(string, CookieOptions): void, function(CookieOptions): void, function(string, CookieOptions): void]}
 * A tuple containing the cookie value, a function to set the cookie, a function to remove the cookie, and a function to update the cookie
 */
export const useCookie = (name) => {
    const {cookies, setCookie, deleteCookie, updateCookie} = useCookies();
    const value = cookies[name];

    const setValue = (newValue, options) => {
        setCookie(name, newValue, options);
    };

    const removeValue = (options) => {
        deleteCookie(name, options);
    };

    const updateValue = (newValue, options) => {
        updateCookie(name, newValue, options);
    };

    return [value, setValue, removeValue, updateValue];
};

/**
 * Helper function to parse cookies
 * @param {string} cookieString - The cookie string to parse
 * @param {Object.<string, string>} [initialCookies] - Initial cookies to include
 * @returns {Object.<string, string>} Parsed cookies
 */
const parseCookies = (cookieString, initialCookies = {}) => {
    return cookieString.split("; ").reduce((acc, cookie) => {
        const [key, value] = cookie.split("=");
        acc[key] = decodeURIComponent(value);
        return acc;
    }, initialCookies);
};