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
 * @property {function(string, string, CookieOptions): boolean} setCookie - Set a cookie
 * @property {function(string, CookieOptions): boolean} deleteCookie - Delete a cookie
 * @property {Object.<string, string>} getAllCookies - Get all cookies
 * @property {function(): boolean} clearAllCookies - Clear all cookies
 * @property {function(string): boolean} hasCookie - Check if a cookie exists
 * @property {function(string, string, CookieOptions): boolean} updateCookie - Update a cookie
 * @property {function(function(string, string): boolean): Object.<string, string>} filterCookies - Filter cookies
 * @property {function(): string} serializeCookies - Serialize all cookies
 * @property {function(string): boolean} deserializeCookies - Deserialize cookies
 * @property {string[]} cookieNames - Names of all cookies
 * @property {string[]} cookieValues - Values of all cookies
 * @property {Array.<[string, string]>} cookieEntries - Entries of all cookies
 * @property {number} cookieCount - Number of cookies
 * @property {function(string): boolean} hasCookieValue - Check if a cookie value exists
 * @property {function(RegExp): Object.<string, string>} getCookiesByPattern - Get cookies by name pattern
 * @property {function(Object.<string, string>, CookieOptions): boolean} setMultipleCookies - Set multiple cookies
 * @property {function(string[], CookieOptions): boolean} deleteMultipleCookies - Delete multiple cookies
 * @property {function(string, boolean): boolean} setConsentForCategory - Set consent for a cookie category
 * @property {CookieConsent} cookieConsent - Current cookie consent
 * @property {boolean} isInitialized - Whether the CookieManager is initialized
 * @property {Object.<string, string>} COOKIE_CATEGORIES - Cookie categories
 * @property {function(string): number} getCookieSize - Get the size of a cookie in bytes
 * @property {function(): number} getTotalCookieSize - Get the total size of all cookies
 * @property {function(): { atRisk: boolean, percentUsed: number, totalBytes: number }} getCookieSizeStatus - Check if total cookie size is approaching browser limits
 * @property {function(): void} startBatch - Start a cookie batch operation
 * @property {function(): boolean} endBatch - End a cookie batch operation and apply all changes
 * @property {function(): string} generateCSRFToken - Generate a CSRF token and store it in a cookie
 * @property {string} storageMechanism - The storage mechanism being used ('cookies', 'localStorage', or 'memory')
 */

const CookieContext = createContext();

/**
 * Cookie categories
 * @type {Object.<string, string>}
 */
export const COOKIE_CATEGORIES = {
    ESSENTIAL: 'essential',
    FUNCTIONAL: 'functional',
    ANALYTICS: 'analytics',
    MARKETING: 'marketing'
};

/** Maximum size of a cookie in bytes */
const COOKIE_MAX_SIZE = 4096; // 4KB

/** Maximum total size of all cookies in bytes (conservative estimate) */
const COOKIE_MAX_TOTAL_SIZE = 4 * 1024 * 1024; // 4MB

/**
 * Logger for CookieManager
 * @type {Object}
 */
const logger = {
    warn: (message) => console.warn(`[CookieManager] ${message}`),
    error: (message) => console.error(`[CookieManager] ${message}`),
    info: (message) => console.info(`[CookieManager] ${message}`)
};

/**
 * Helper function to parse cookies
 * @param {string} cookieString - The cookie string to parse
 * @param {Object.<string, string>} [initialCookies] - Initial cookies to include
 * @returns {Object.<string, string>} Parsed cookies
 */
export const parseCookies = (cookieString, initialCookies = {}) => {
    if (!cookieString) {
        return {...initialCookies};
    }

    try {
        return cookieString.split(';')
            .reduce((acc, cookie) => {
                const [keyPart, ...valueParts] = cookie.trim().split('=');
                const key = keyPart.trim();
                const value = valueParts.join('='); // Handle values containing '='

                if (key && value !== undefined) {
                    acc[key] = value;
                }
                return acc;
            }, {...initialCookies});
    } catch (error) {
        console.error('[CookieManager] Failed to parse cookies:', error);
        return {...initialCookies};
    }
};

/**
 * Key Management System for encryption/decryption
 * @class
 */
class KeyManagementSystem {
    constructor() {
        this.key = null;
        this.isInitialized = false;
    }

    /**
     * Initialize the key management system
     * @returns {Promise<void>}
     */
    async initialize() {
        if (!this.isInitialized) {
            try {
                // Try to retrieve existing key from localStorage
                if (typeof window !== 'undefined' && window.localStorage) {
                    const storedKey = window.localStorage.getItem('cookie_encryption_key');
                    if (storedKey) {
                        this.key = storedKey;
                    } else {
                        this.key = await this.generateKey();
                        window.localStorage.setItem('cookie_encryption_key', this.key);
                    }
                } else {
                    this.key = await this.generateKey();
                }
                this.isInitialized = true;
                logger.info('Key management system initialized successfully');
            } catch (error) {
                // Fallback to a new key if there's any error
                logger.error(`Failed to initialize key: ${error.message}`);
                this.key = CryptoJS.lib.WordArray.random(256 / 8).toString();
                this.isInitialized = true;
            }
        }
    }

    /**
     * Generate a secure key
     * @returns {Promise<string>}
     */
    async generateKey() {
        return CryptoJS.lib.WordArray.random(256 / 8).toString();
    }

    /**
     * Get the current key
     * @returns {string}
     * @throws {Error} If the key management system is not initialized
     */
    getKey() {
        if (!this.isInitialized) {
            // Fallback instead of throwing
            logger.warn("Key management system not initialized, using fallback key");
            return CryptoJS.lib.WordArray.random(256 / 8).toString();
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
 * @param {boolean} [props.useLocalStorageFallback=true] - Whether to use localStorage as a fallback when cookies are disabled
 * @param {number} [props.initTimeout=2000] - Timeout in ms for initialization before using fallback
 * @returns {React.ReactElement} The CookieProvider component
 */
export const CookieProvider = ({
                                   children,
                                   cookies: initialCookies = {},
                                   environment = "browser",
                                   useLocalStorageFallback = true,
                                   initTimeout = 2000
                               }) => {
    const [isInitialized, setIsInitialized] = useState(false);
    const [cookiesEnabled, setCookiesEnabled] = useState(true);
    const [batchMode, setBatchMode] = useState(false);
    const [batchedCookies, setBatchedCookies] = useState([]);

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

    /**
     * Start a cookie batch operation
     * Multiple cookie operations will be batched together
     * @returns {void}
     */
    const startBatch = useCallback(() => {
        setBatchMode(true);
        setBatchedCookies([]);
    }, []);

    /**
     * End a cookie batch operation and apply all changes
     * @returns {boolean} Whether the batch was applied successfully
     */
    const endBatch = useCallback(() => {
        if (!batchMode) return true; // No-op if not in batch mode

        try {
            if (batchedCookies.length > 0) {
                // Get the current storage mechanism at the time the function is called
                const currentMechanism = environment === "browser" && typeof window !== "undefined"
                    ? (cookiesEnabled ? "cookies" : (useLocalStorageFallback && window.localStorage ? "localStorage" : "memory"))
                    : "memory";

                if (environment === "browser" && typeof window !== "undefined" && currentMechanism === "cookies") {
                    // Apply all batched cookies at once
                    batchedCookies.forEach(({cookieString}) => {
                        document.cookie = cookieString;
                    });
                } else if (currentMechanism === "localStorage") {
                    // Apply all batched cookies to localStorage
                    batchedCookies.forEach(({name, encodedValue}) => {
                        localStorage.setItem(`cookie_${name}`, encodedValue);
                    });
                }

                // Update state once for all cookies
                setCookies(prevCookies => {
                    const newCookies = {...prevCookies};
                    batchedCookies.forEach(({name, encodedValue}) => {
                        newCookies[name] = encodedValue;
                    });
                    return newCookies;
                });
            }

            setBatchMode(false);
            setBatchedCookies([]);
            return true;
        } catch (error) {
            logger.error(`Failed to apply batched cookies: ${error.message}`);
            setBatchMode(false);
            setBatchedCookies([]);
            return false;
        }
    }, [batchMode, batchedCookies, environment, cookiesEnabled, useLocalStorageFallback]);
    

    // Test if cookies are enabled
    useEffect(() => {
        if (environment === "browser" && typeof window !== "undefined") {
            try {
                document.cookie = "cookietest=1; SameSite=Strict;";
                const enabled = document.cookie.indexOf("cookietest=") !== -1;
                document.cookie = "cookietest=1; SameSite=Strict; expires=Thu, 01-Jan-1970 00:00:01 GMT";
                setCookiesEnabled(enabled);

                if (!enabled) {
                    logger.info("Cookies are disabled, using fallback storage mechanism");
                }
            } catch (e) {
                setCookiesEnabled(false);
                logger.info("Cookies are disabled, using fallback storage mechanism");
            }
        }
    }, [environment]);

    // Get appropriate storage mechanism
    const storageMechanism = useMemo(() => {
        if (environment === "browser" && typeof window !== "undefined") {
            if (cookiesEnabled) {
                return "cookies";
            } else if (useLocalStorageFallback && window.localStorage) {
                return "localStorage";
            }
        }
        return "memory";
    }, [environment, cookiesEnabled, useLocalStorageFallback]);

    // Update endBatch when storageMechanism changes
    useEffect(() => {
        // This ensures endBatch has access to the latest storageMechanism value
        if (batchMode && batchedCookies.length > 0) {
            // Re-trigger end batch with new storageMechanism
            endBatch();
        }
    }, [storageMechanism, batchMode, batchedCookies.length, endBatch]);

    // Load cookies from localStorage if using localStorage as fallback
    useEffect(() => {
        if (storageMechanism === "localStorage" && typeof window !== "undefined" && window.localStorage) {
            try {
                const newCookies = {};
                const now = Date.now();

                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    if (key && key.startsWith('cookie_') && !key.endsWith('_expires')) {
                        const name = key.substring(7); // Remove 'cookie_' prefix
                        const expiresKey = `cookie_${name}_expires`;
                        const expires = localStorage.getItem(expiresKey);

                        // Check if cookie is expired
                        if (expires && parseInt(expires) <= now) {
                            localStorage.removeItem(key);
                            localStorage.removeItem(expiresKey);
                        } else {
                            newCookies[name] = localStorage.getItem(key);
                        }
                    }
                }

                setCookies(prevCookies => ({
                    ...prevCookies,
                    ...newCookies
                }));
            } catch (error) {
                logger.error(`Failed to load cookies from localStorage: ${error.message}`);
            }
        }
    }, [storageMechanism]);

    useEffect(() => {
        // Add initialization timeout to prevent infinite loading
        const timeoutId = setTimeout(() => {
            if (!isInitialized) {
                logger.warn("Initialization timed out, using fallback mode");
                setIsInitialized(true);
            }
        }, initTimeout);

        let mounted = true;

        const initializeKeyManagement = async () => {
            try {
                await keyManagementSystem.initialize();
                if (mounted) {
                    setIsInitialized(true);
                    logger.info("CookieProvider initialized successfully");
                }
            } catch (error) {
                if (mounted) {
                    logger.error(`Failed to initialize CookieProvider: ${error.message}`);
                    // Still initialize to avoid blocking the UI
                    setIsInitialized(true);
                }
            }
        };

        initializeKeyManagement();

        // Clean up timeout and prevent state updates after unmount
        return () => {
            mounted = false;
            clearTimeout(timeoutId);
        };
    }, [initTimeout, isInitialized]);

    /**
     * Encrypt a value
     * @param {string} value - The value to encrypt
     * @returns {string} The encrypted value
     */
    const encryptValue = useCallback((value) => {
        if (!value) return value;

        try {
            const key = keyManagementSystem.getKey();
            return CryptoJS.AES.encrypt(value, key).toString();
        } catch (error) {
            logger.error(`Failed to encrypt value: ${error.message}`);
            return value;
        }
    }, []);

    /**
     * Decrypt a value
     * @param {string} value - The value to decrypt
     * @returns {string} The decrypted value
     */
    const decryptValue = useCallback((value) => {
        if (!value) return value;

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

        // For localStorage fallback, check expiration
        if (storageMechanism === "localStorage" && typeof window !== "undefined" && window.localStorage) {
            try {
                const expiresKey = `cookie_${name}_expires`;
                const expires = localStorage.getItem(expiresKey);

                if (expires && parseInt(expires) <= Date.now()) {
                    localStorage.removeItem(`cookie_${name}`);
                    localStorage.removeItem(expiresKey);
                    return undefined;
                }
            } catch (error) {
                logger.error(`Failed to check cookie expiration: ${error.message}`);
            }
        }

        const value = cookies[name] ? decodeURIComponent(cookies[name]) : undefined;
        return value ? decryptValue(value) : undefined;
    }, [cookies, decryptValue, storageMechanism]);

    /**
     * Set a cookie
     * @param {string} name - The name of the cookie
     * @param {string} value - The value of the cookie
     * @param {CookieOptions} [options] - The options for the cookie
     * @returns {boolean} Whether the cookie was set successfully
     */
    const setCookie = useCallback((name, value, options = {}) => {
        try {
            if (!name || value === undefined) {
                logger.warn("Both name and value are required to set a cookie");
                return false;
            }

            const {category = COOKIE_CATEGORIES.ESSENTIAL, ...restOptions} = options;

            if (!cookieConsent[category] && category !== COOKIE_CATEGORIES.ESSENTIAL) {
                logger.warn(`Cannot set cookie "${name}" because consent for category "${category}" has not been given.`);
                return false;
            }

            const encodedValue = encodeURIComponent(encryptValue(value));

            if (encodedValue.length > COOKIE_MAX_SIZE) {
                logger.warn(`Cookie "${name}" exceeds the maximum size of 4KB`);
                return false;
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

            // If in batch mode, store the cookie operation for later
            if (batchMode) {
                setBatchedCookies(prevBatched => [
                    ...prevBatched,
                    {name, encodedValue, cookieString}
                ]);
                return true;
            }

            // Store based on mechanism
            if (storageMechanism === "cookies") {
                if (environment === "browser" && typeof window !== "undefined") {
                    document.cookie = cookieString;
                }
            } else if (storageMechanism === "localStorage") {
                try {
                    localStorage.setItem(`cookie_${name}`, encodedValue);
                    // Store expiration separately
                    if (restOptions.maxAge) {
                        const expires = Date.now() + restOptions.maxAge * 1000;
                        localStorage.setItem(`cookie_${name}_expires`, expires.toString());
                    } else if (restOptions.expires) {
                        const expires = new Date(restOptions.expires).getTime();
                        localStorage.setItem(`cookie_${name}_expires`, expires.toString());
                    }
                } catch (storageError) {
                    logger.error(`Failed to write to localStorage: ${storageError.message}`);
                    return false;
                }
            }

            setCookies((prevCookies) => ({
                ...prevCookies,
                [name]: encodedValue,
            }));

            return true;
        } catch (error) {
            logger.error(`Failed to set cookie "${name}": ${error.message}`);
            return false;
        }
    }, [cookieConsent, environment, storageMechanism, encryptValue, batchMode]);

    /**
     * Delete a cookie
     * @param {string} name - The name of the cookie to delete
     * @param {CookieOptions} [options] - The options for the cookie
     * @returns {boolean} Whether the cookie was deleted successfully
     */
    const deleteCookie = useCallback((name, options = {}) => {
        try {
            if (!name) {
                logger.warn("Name is required to delete a cookie");
                return false;
            }

            if (storageMechanism === "cookies") {
                const deleteOptions = {
                    ...options,
                    expires: "Thu, 01 Jan 1970 00:00:00 UTC",
                };

                setCookie(name, "", deleteOptions);
            } else if (storageMechanism === "localStorage") {
                try {
                    localStorage.removeItem(`cookie_${name}`);
                    localStorage.removeItem(`cookie_${name}_expires`);
                } catch (storageError) {
                    logger.error(`Failed to remove from localStorage: ${storageError.message}`);
                    return false;
                }
            }

            setCookies((prevCookies) => {
                const newCookies = {...prevCookies};
                delete newCookies[name];
                return newCookies;
            });

            return true;
        } catch (error) {
            logger.error(`Failed to delete cookie "${name}": ${error.message}`);
            return false;
        }
    }, [setCookie, storageMechanism]);

    /**
     * Get all cookies
     * @returns {Object.<string, string>} All cookies
     */
    const getAllCookies = useMemo(() => {
        return Object.entries(cookies).reduce((acc, [key, value]) => {
            try {
                acc[key] = decryptValue(decodeURIComponent(value));
            } catch (error) {
                logger.error(`Failed to decrypt cookie "${key}": ${error.message}`);
                acc[key] = decodeURIComponent(value);
            }
            return acc;
        }, {});
    }, [cookies, decryptValue]);

    /**
     * Clear all cookies
     * @returns {boolean} Whether all cookies were cleared successfully
     */
    const clearAllCookies = useCallback(() => {
        try {
            const cookieKeys = Object.keys(cookies);

            // Start batch mode for better performance
            startBatch();

            cookieKeys.forEach((name) => {
                deleteCookie(name);
            });

            // End batch mode and apply changes
            endBatch();

            return true;
        } catch (error) {
            logger.error(`Failed to clear all cookies: ${error.message}`);
            return false;
        }
    }, [cookies, deleteCookie, startBatch, endBatch]);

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

        return Object.prototype.hasOwnProperty.call(cookies, name);
    }, [cookies]);

    /**
     * Update a cookie
     * @param {string} name - The name of the cookie
     * @param {string} value - The new value of the cookie
     * @param {CookieOptions} [options] - The options for the cookie
     * @returns {boolean} Whether the cookie was updated successfully
     */
    const updateCookie = useCallback((name, value, options = {}) => {
        if (!name || value === undefined) {
            logger.warn("Both name and value are required to update a cookie");
            return false;
        }

        return setCookie(name, value, options);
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
            try {
                const decryptedValue = decryptValue(decodeURIComponent(value));
                if (predicate(key, decryptedValue)) {
                    acc[key] = decryptedValue;
                }
            } catch (error) {
                logger.error(`Failed to decrypt cookie "${key}" for filtering: ${error.message}`);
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
     * @returns {boolean} Whether the cookies were deserialized successfully
     */
    const deserializeCookies = useCallback((serializedCookies) => {
        if (typeof serializedCookies !== "string") {
            logger.warn("Serialized cookies must be a string");
            return false;
        }

        try {
            const parsedCookies = JSON.parse(serializedCookies);

            // Start batch mode for better performance
            startBatch();

            Object.entries(parsedCookies).forEach(([key, value]) => {
                setCookie(key, value);
            });

            // End batch mode and apply changes
            endBatch();

            return true;
        } catch (error) {
            logger.error(`Failed to deserialize cookies: ${error.message}`);
            return false;
        }
    }, [setCookie, startBatch, endBatch]);

    /** @type {string[]} Names of all cookies */
    const cookieNames = useMemo(() => Object.keys(cookies), [cookies]);

    /** @type {string[]} Values of all cookies */
    const cookieValues = useMemo(() => {
        return Object.values(cookies).map(value => {
            try {
                return decryptValue(decodeURIComponent(value));
            } catch (error) {
                logger.error(`Failed to decrypt cookie value: ${error.message}`);
                return decodeURIComponent(value);
            }
        });
    }, [cookies, decryptValue]);

    /** @type {Array.<[string, string]>} Entries of all cookies */
    const cookieEntries = useMemo(() => {
        return Object.entries(cookies).map(([key, value]) => {
            try {
                return [key, decryptValue(decodeURIComponent(value))];
            } catch (error) {
                logger.error(`Failed to decrypt cookie "${key}": ${error.message}`);
                return [key, decodeURIComponent(value)];
            }
        });
    }, [cookies, decryptValue]);

    /** @type {number} Number of cookies */
    const cookieCount = useMemo(() => cookieNames.length, [cookieNames]);

    /**
     * Check if a cookie value exists
     * @param {string} value - The value to check
     * @returns {boolean} Whether the cookie value exists
     */
    const hasCookieValue = useCallback((value) => {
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
     * @returns {boolean} Whether all cookies were set successfully
     */
    const setMultipleCookies = useCallback((cookieMap, options = {}) => {
        if (typeof cookieMap !== "object" || cookieMap === null) {
            logger.warn("Cookie map must be an object");
            return false;
        }

        try {
            // Start batch mode for better performance
            startBatch();

            Object.entries(cookieMap).forEach(([name, value]) => {
                setCookie(name, value, options);
            });

            // End batch mode and apply changes
            endBatch();

            return true;
        } catch (error) {
            logger.error(`Failed to set multiple cookies: ${error.message}`);
            return false;
        }
    }, [setCookie, startBatch, endBatch]);

    /**
     * Delete multiple cookies
     * @param {string[]} names - The names of the cookies to delete
     * @param {CookieOptions} [options] - The options for the cookies
     * @returns {boolean} Whether all cookies were deleted successfully
     */
    const deleteMultipleCookies = useCallback((names, options = {}) => {
        if (!Array.isArray(names)) {
            logger.warn("Names must be an array");
            return false;
        }

        try {
            // Start batch mode for better performance
            startBatch();

            names.forEach((name) => deleteCookie(name, options));

            // End batch mode and apply changes
            endBatch();

            return true;
        } catch (error) {
            logger.error(`Failed to delete multiple cookies: ${error.message}`);
            return false;
        }
    }, [deleteCookie, startBatch, endBatch]);

    /**
     * Set consent for a cookie category
     * @param {string} category - The category to set consent for
     * @param {boolean} consent - Whether consent is given
     * @returns {boolean} Whether consent was set successfully
     */
    const setConsentForCategory = useCallback((category, consent) => {
        try {
            if (!Object.values(COOKIE_CATEGORIES).includes(category)) {
                logger.warn(`Invalid cookie category: ${category}`);
                return false;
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

            return true;
        } catch (error) {
            logger.error(`Failed to set consent for category "${category}": ${error.message}`);
            return false;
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
     * Get the size of a cookie in bytes
     * @param {string} name - The name of the cookie
     * @returns {number} The size of the cookie in bytes
     */
    const getCookieSize = useCallback((name) => {
        if (!hasCookie(name)) {
            return 0;
        }

        const value = cookies[name];
        return (name.length + value.length + 1); // name + value + '='
    }, [cookies, hasCookie]);

    /**
     * Get the total size of all cookies
     * @returns {number} The total size of all cookies in bytes
     */
    const getTotalCookieSize = useCallback(() => {
        return Object.entries(cookies).reduce((total, [name, value]) => {
            return total + name.length + value.length + 1; // name + value + '='
        }, 0);
    }, [cookies]);

    /**
     * Check if total cookie size is approaching browser limits
     * @returns {{ atRisk: boolean, percentUsed: number, totalBytes: number }} Status of cookie storage
     */
    const getCookieSizeStatus = useCallback(() => {
        const totalBytes = getTotalCookieSize();
        const percentUsed = (totalBytes / COOKIE_MAX_TOTAL_SIZE) * 100;
        const atRisk = percentUsed > 80; // Warning at 80% capacity

        return {atRisk, percentUsed, totalBytes};
    }, [getTotalCookieSize]);

    /**
     * Generate a CSRF token and store it in a cookie
     * @returns {string} The generated CSRF token
     */
    const generateCSRFToken = useCallback(() => {
        try {
            const token = CryptoJS.lib.WordArray.random(128 / 8).toString();
            setCookie('csrf_token', token, {
                httpOnly: false,
                sameSite: 'Strict',
                category: COOKIE_CATEGORIES.ESSENTIAL
            });
            return token;
        } catch (error) {
            logger.error(`Failed to generate CSRF token: ${error.message}`);
            return '';
        }
    }, [setCookie]);

    /** @type {CookieContextValue} The context value for the CookieProvider */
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
        isInitialized,
        COOKIE_CATEGORIES,
        getCookieSize,
        getTotalCookieSize,
        getCookieSizeStatus,
        startBatch,
        endBatch,
        generateCSRFToken,
        storageMechanism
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
        isInitialized,
        getCookieSize,
        getTotalCookieSize,
        getCookieSizeStatus,
        startBatch,
        endBatch,
        generateCSRFToken,
        storageMechanism
    ]);

    // Display a loading indicator while initializing but limit with a timeout
    if (!isInitialized) {
        logger.info("CookieProvider is initializing...");
        // Instead of returning null, render a placeholder without hooks
        return (
            <div data-testid="cookie-provider-loading">
                Initializing cookie manager...
            </div>
        );
    }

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
 * @returns {[string | undefined, function(string, CookieOptions): boolean, function(CookieOptions): boolean]}
 * A tuple containing the cookie value, a function to set the cookie, and a function to remove the cookie
 */
export const useCookie = (name) => {
    const {getCookie, setCookie, deleteCookie} = useCookies();
    const value = getCookie(name);

    const setValue = useCallback((newValue, options) => {
        return setCookie(name, newValue, options);
    }, [name, setCookie]);

    const removeValue = useCallback((options) => {
        return deleteCookie(name, options);
    }, [name, deleteCookie]);

    return [value, setValue, removeValue];
};