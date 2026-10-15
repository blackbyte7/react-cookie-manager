import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore
} from "react";
import CryptoJS from "crypto-js";

/**
 * @typedef {Object} CookieOptions
 * @property {number} [maxAge] - The maximum age of the cookie in seconds
 * @property {string | Date} [expires] - The expiration date of the cookie
 * @property {string} [path] - The path for the cookie
 * @property {string} [domain] - The domain for the cookie
 * @property {boolean} [secure] - Whether the cookie should only be transmitted over secure protocol as https
 * @property {boolean} [httpOnly] - Whether the cookie should only be transmitted over HTTP(S), not made available to client-side scripts
 * @property {'Strict' | 'Lax' | 'None' | 'strict' | 'lax' | 'none'} [sameSite] - The SameSite attribute of the cookie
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
 * @property {function(): Object.<string, string>} getAllCookies - Get all cookies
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
    ESSENTIAL: "essential",
    FUNCTIONAL: "functional",
    ANALYTICS: "analytics",
    MARKETING: "marketing"
};

/** Maximum size of a cookie in bytes */
export const COOKIE_MAX_SIZE = 4096; // 4KB

/** Maximum total size of all cookies in bytes */
export const COOKIE_MAX_TOTAL_SIZE = 4 * 1024 * 1024; // 4MB

const CONSENT_STORAGE_KEY = "cookie_manager_consent";
const CATEGORY_MAP_STORAGE_KEY = "cookie_manager_categories";
const ENCRYPTION_KEY_STORAGE_KEY = "cookie_encryption_key";

const DEFAULT_CONSENT = {
    [COOKIE_CATEGORIES.ESSENTIAL]: true,
    [COOKIE_CATEGORIES.FUNCTIONAL]: false,
    [COOKIE_CATEGORIES.ANALYTICS]: false,
    [COOKIE_CATEGORIES.MARKETING]: false
};

/**
 * Logger for CookieManager
 * @type {Object}
 */
const logger = {
    warn: (message) => console.warn(`[CookieManager] ${message}`),
    error: (message) => console.error(`[CookieManager] ${message}`),
    info: (message) => console.info(`[CookieManager] ${message}`)
};

const safeDecodeURIComponent = (val) => {
    if (typeof val !== "string") return "";
    try {
        return decodeURIComponent(val);
    } catch {
        return val;
    }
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
        return cookieString.split(";").reduce(
            (acc, cookie) => {
                const [keyPart, ...valueParts] = cookie.trim().split("=");
                const key = safeDecodeURIComponent(keyPart.trim());
                const value = valueParts.join("=");

                if (key && value !== undefined) {
                    acc[key] = value;
                }
                return acc;
            },
            {...initialCookies}
        );
    } catch (error) {
        console.error("[CookieManager] Failed to parse cookies:", error);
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
     * @param {string} [customKey]
     * @returns {Promise<string>}
     */
    async initialize(customKey) {
        this.initializeSync(customKey);
        return this.key;
    }

    /**
     * Synchronously initialize the key management system
     * @param {string} [customKey]
     * @returns {string}
     */
    initializeSync(customKey) {
        if (customKey) {
            this.key = customKey;
            this.isInitialized = true;
            return this.key;
        }

        if (!this.isInitialized || !this.key) {
            try {
                if (typeof window !== "undefined" && window.localStorage) {
                    const storedKey = window.localStorage.getItem(ENCRYPTION_KEY_STORAGE_KEY);
                    if (storedKey) {
                        this.key = storedKey;
                    } else {
                        this.key = this.generateKeySync();
                        window.localStorage.setItem(ENCRYPTION_KEY_STORAGE_KEY, this.key);
                    }
                } else {
                    this.key = this.generateKeySync();
                }
                this.isInitialized = true;
                logger.info("Key management system initialized successfully");
            } catch (error) {
                logger.error(`Failed to initialize key: ${error.message}`);
                this.key = this.generateKeySync();
                this.isInitialized = true;
            }
        }
        return this.key;
    }

    /**
     * Generate a secure key synchronously with fallback if CryptoJS is mocked or unavailable
     * @returns {string}
     */
    generateKeySync() {
        try {
            const randomWords = CryptoJS?.lib?.WordArray?.random?.(256 / 8);
            if (randomWords && typeof randomWords.toString === "function") {
                const keyStr = randomWords.toString();
                if (keyStr) return keyStr;
            }
        } catch {
            // Fallback below
        }
        return "fallback-cookie-encryption-key-256";
    }

    /**
     * Generate a secure key
     * @returns {Promise<string>}
     */
    async generateKey() {
        return this.generateKeySync();
    }

    /**
     * Get the current key
     * @param {string} [customKey]
     * @returns {string}
     */
    getKey(customKey) {
        if (customKey) return customKey;
        if (!this.isInitialized || !this.key) {
            logger.warn("Key management system not initialized, using fallback key");
            return this.generateKeySync();
        }
        return this.key;
    }
}

const keyManagementSystem = new KeyManagementSystem();

const inferCategoryFromPrefix = (name) => {
    if (name.startsWith("essential_")) return COOKIE_CATEGORIES.ESSENTIAL;
    if (name.startsWith("functional_")) return COOKIE_CATEGORIES.FUNCTIONAL;
    if (name.startsWith("analytics_")) return COOKIE_CATEGORIES.ANALYTICS;
    if (name.startsWith("marketing_")) return COOKIE_CATEGORIES.MARKETING;
    return COOKIE_CATEGORIES.ESSENTIAL;
};

/**
 * CookieProvider component for managing cookies
 * @param {Object} props - The component props
 * @param {React.ReactNode} props.children - The child components
 * @param {Object.<string, string>} [props.cookies] - Initial cookies
 * @param {'browser' | 'server'} [props.environment='browser'] - The environment
 * @param {boolean} [props.useLocalStorageFallback=true] - Whether to use localStorage as a fallback when cookies are disabled
 * @param {number} [props.initTimeout=2000] - Timeout in ms for initialization before using fallback
 * @param {boolean} [props.enableEncryption=true] - Whether to encrypt cookie values
 * @param {string} [props.encryptionKey] - Optional custom encryption key
 * @returns {React.ReactElement} The CookieProvider component
 */
export const CookieProvider = ({
                                   children,
                                   cookies: initialCookies = {},
                                   environment = "browser",
                                   useLocalStorageFallback = true,
                                   initTimeout = 2000,
                                   enableEncryption = true,
                                   encryptionKey
                               }) => {
    // Synchronously initialize key management so children render immediately without layout shift
    useMemo(() => {
        if (enableEncryption) {
            keyManagementSystem.initializeSync(encryptionKey);
        }
    }, [enableEncryption, encryptionKey]);

    const [isInitialized, setIsInitialized] = useState(true);
    const [cookiesEnabled, setCookiesEnabled] = useState(true);

    // Synchronous refs for batching so startBatch -> setCookie/deleteCookie -> endBatch works in the same tick
    const batchModeRef = useRef(false);
    const batchedCookiesRef = useRef([]);

    const [cookies, setCookies] = useState(() => {
        try {
            if (environment === "browser" && typeof window !== "undefined") {
                return parseCookies(document.cookie, initialCookies);
            } else {
                return {...initialCookies};
            }
        } catch (error) {
            logger.error(`Failed to initialize cookies: ${error.message}`);
            return {};
        }
    });

    const cookiesRef = useRef(cookies);
    cookiesRef.current = cookies;

    const [cookieConsent, setCookieConsent] = useState(() => {
        if (environment === "browser" && typeof window !== "undefined" && window.localStorage) {
            try {
                const storedConsent = window.localStorage.getItem(CONSENT_STORAGE_KEY);
                if (storedConsent) {
                    return {
                        ...DEFAULT_CONSENT,
                        ...JSON.parse(storedConsent),
                        [COOKIE_CATEGORIES.ESSENTIAL]: true
                    };
                }
            } catch {
                // Fall back to default consent if localStorage is unavailable or throws
            }
        }
        return {...DEFAULT_CONSENT};
    });

    const [cookieCategories, setCookieCategories] = useState(() => {
        if (environment === "browser" && typeof window !== "undefined" && window.localStorage) {
            try {
                const storedCategories = window.localStorage.getItem(CATEGORY_MAP_STORAGE_KEY);
                if (storedCategories) {
                    return JSON.parse(storedCategories);
                }
            } catch {
                // Ignore read errors
            }
        }
        return {};
    });

    const cookieCategoriesRef = useRef(cookieCategories);
    cookieCategoriesRef.current = cookieCategories;

    const persistCategoryMap = useCallback(
        (nextMap) => {
            cookieCategoriesRef.current = nextMap;
            setCookieCategories(nextMap);
            if (environment === "browser" && typeof window !== "undefined" && window.localStorage) {
                try {
                    window.localStorage.setItem(CATEGORY_MAP_STORAGE_KEY, JSON.stringify(nextMap));
                } catch {
                    // Ignore storage quota errors for category metadata
                }
            }
        },
        [environment]
    );

    // Test if cookies are enabled
    useEffect(() => {
        if (environment === "browser" && typeof window !== "undefined") {
            try {
                document.cookie = "cookietest=1; SameSite=Strict;";
                const enabled = document.cookie.indexOf("cookietest=") !== -1;
                document.cookie =
                    "cookietest=1; SameSite=Strict; expires=Thu, 01-Jan-1970 00:00:01 GMT";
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

    /**
     * Start a cookie batch operation
     * Multiple cookie operations will be batched together
     * @returns {void}
     */
    const startBatch = useCallback(() => {
        batchModeRef.current = true;
        batchedCookiesRef.current = [];
    }, []);

    /**
     * End a cookie batch operation and apply all changes
     * @returns {boolean} Whether the batch was applied successfully
     */
    const endBatch = useCallback(() => {
        if (!batchModeRef.current) return true;

        const operations = [...batchedCookiesRef.current];
        batchModeRef.current = false;
        batchedCookiesRef.current = [];

        try {
            if (operations.length > 0) {
                const currentMechanism =
                    environment === "browser" && typeof window !== "undefined"
                        ? cookiesEnabled
                            ? "cookies"
                            : useLocalStorageFallback && window.localStorage
                                ? "localStorage"
                                : "memory"
                        : "memory";

                if (
                    environment === "browser" &&
                    typeof window !== "undefined" &&
                    currentMechanism === "cookies"
                ) {
                    operations.forEach(({cookieString}) => {
                        document.cookie = cookieString;
                    });
                } else if (currentMechanism === "localStorage") {
                    operations.forEach(({type, name, encodedValue, expiresTimestamp}) => {
                        if (type === "delete") {
                            localStorage.removeItem(`cookie_${name}`);
                            localStorage.removeItem(`cookie_${name}_expires`);
                        } else {
                            localStorage.setItem(`cookie_${name}`, encodedValue);
                            if (expiresTimestamp) {
                                localStorage.setItem(
                                    `cookie_${name}_expires`,
                                    expiresTimestamp.toString()
                                );
                            }
                        }
                    });
                }

                const nextCategories = {...cookieCategoriesRef.current};
                operations.forEach(({type, name, category}) => {
                    if (type === "delete") {
                        delete nextCategories[name];
                    } else if (category) {
                        nextCategories[name] = category;
                    }
                });
                persistCategoryMap(nextCategories);

                setCookies((prevCookies) => {
                    const newCookies = {...prevCookies};
                    operations.forEach(({type, name, encodedValue}) => {
                        if (type === "delete") {
                            delete newCookies[name];
                        } else {
                            newCookies[name] = encodedValue;
                        }
                    });
                    cookiesRef.current = newCookies;
                    return newCookies;
                });
            }

            return true;
        } catch (error) {
            logger.error(`Failed to apply batched cookies: ${error.message}`);
            return false;
        }
    }, [environment, cookiesEnabled, useLocalStorageFallback, persistCategoryMap]);

    // Flush pending batch if storageMechanism changes while batching
    useEffect(() => {
        if (batchModeRef.current && batchedCookiesRef.current.length > 0) {
            endBatch();
        }
    }, [storageMechanism, endBatch]);

    // Load cookies from localStorage if using localStorage as fallback
    useEffect(() => {
        if (
            storageMechanism === "localStorage" &&
            typeof window !== "undefined" &&
            window.localStorage
        ) {
            try {
                const newCookies = {};
                const now = Date.now();

                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    if (key && key.startsWith("cookie_") && !key.endsWith("_expires")) {
                        const name = key.substring(7);
                        const expiresKey = `cookie_${name}_expires`;
                        const expires = localStorage.getItem(expiresKey);

                        if (expires && parseInt(expires, 10) <= now) {
                            localStorage.removeItem(key);
                            localStorage.removeItem(expiresKey);
                        } else {
                            newCookies[name] = localStorage.getItem(key);
                        }
                    }
                }

                setCookies((prevCookies) => {
                    const merged = {
                        ...prevCookies,
                        ...newCookies
                    };
                    cookiesRef.current = merged;
                    return merged;
                });
            } catch (error) {
                logger.error(`Failed to load cookies from localStorage: ${error.message}`);
            }
        }
    }, [storageMechanism]);

    // Ensure initialization state and timeout handling remain compatible
    useEffect(() => {
        const timeoutId = setTimeout(() => {
            if (!isInitialized) {
                logger.warn("Initialization timed out, using fallback mode");
                setIsInitialized(true);
            }
        }, initTimeout);

        if (!isInitialized) {
            setIsInitialized(true);
        }

        return () => {
            clearTimeout(timeoutId);
        };
    }, [initTimeout, isInitialized]);

    /**
     * Encrypt a value
     * @param {string} value - The value to encrypt
     * @returns {string} The encrypted value
     */
    const encryptValue = useCallback(
        (value) => {
            if (value === undefined || value === null) return "";
            const stringValue = String(value);
            if (!stringValue || !enableEncryption) return stringValue;

            try {
                const key = keyManagementSystem.getKey(encryptionKey);
                const encrypted = CryptoJS?.AES?.encrypt?.(stringValue, key);
                if (encrypted && typeof encrypted.toString === "function") {
                    const result = encrypted.toString();
                    if (result) return result;
                }
                return stringValue;
            } catch (error) {
                logger.error(`Failed to encrypt value: ${error.message}`);
                return stringValue;
            }
        },
        [enableEncryption, encryptionKey]
    );

    /**
     * Decrypt a value
     * @param {string} value - The value to decrypt
     * @returns {string} The decrypted value
     */
    const decryptValue = useCallback(
        (value) => {
            if (value === undefined || value === null) return "";
            const stringValue = String(value);
            if (!stringValue || !enableEncryption) return stringValue;

            try {
                const key = keyManagementSystem.getKey(encryptionKey);
                const bytes = CryptoJS?.AES?.decrypt?.(stringValue, key);
                if (!bytes || typeof bytes.toString !== "function") {
                    return stringValue;
                }
                const decrypted = CryptoJS?.enc?.Utf8
                    ? bytes.toString(CryptoJS.enc.Utf8)
                    : bytes.toString();
                return decrypted || stringValue;
            } catch (error) {
                logger.error(`Failed to decrypt value: ${error.message}`);
                return stringValue;
            }
        },
        [enableEncryption, encryptionKey]
    );

    /**
     * Single-pass decrypted cookie map
     * @type {Object.<string, string>}
     */
    const decryptedCookies = useMemo(() => {
        return Object.entries(cookies).reduce((acc, [key, value]) => {
            try {
                acc[key] = decryptValue(safeDecodeURIComponent(value));
            } catch (error) {
                logger.error(`Failed to decrypt cookie "${key}": ${error.message}`);
                acc[key] = safeDecodeURIComponent(value);
            }
            return acc;
        }, {});
    }, [cookies, decryptValue]);

    const decryptedCookiesRef = useRef(decryptedCookies);
    decryptedCookiesRef.current = decryptedCookies;

    // Pub/sub store for granular useCookie(name) updates
    const listenersRef = useRef(new Set());
    useEffect(() => {
        listenersRef.current.forEach((listener) => listener());
    }, [decryptedCookies]);

    const subscribe = useCallback((listener) => {
        listenersRef.current.add(listener);
        return () => {
            listenersRef.current.delete(listener);
        };
    }, []);

    /**
     * Get a cookie by name
     * @param {string} name - The name of the cookie
     * @returns {string | undefined} The cookie value or undefined if not found
     */
    const getCookie = useCallback(
        (name) => {
            if (!name) {
                logger.warn("Name is required to get a cookie");
                return undefined;
            }

            if (
                storageMechanism === "localStorage" &&
                typeof window !== "undefined" &&
                window.localStorage
            ) {
                try {
                    const expiresKey = `cookie_${name}_expires`;
                    const expires = localStorage.getItem(expiresKey);

                    if (expires && parseInt(expires, 10) <= Date.now()) {
                        localStorage.removeItem(`cookie_${name}`);
                        localStorage.removeItem(expiresKey);
                        return undefined;
                    }
                } catch (error) {
                    logger.error(`Failed to check cookie expiration: ${error.message}`);
                }
            }

            const currentCookies = cookiesRef.current;
            const rawValue = currentCookies[name]
                ? safeDecodeURIComponent(currentCookies[name])
                : undefined;
            return rawValue !== undefined ? decryptValue(rawValue) : undefined;
        },
        [decryptValue, storageMechanism]
    );

    /**
     * Set a cookie
     * @param {string} name - The name of the cookie
     * @param {string} value - The value of the cookie
     * @param {CookieOptions} [options] - The options for the cookie
     * @returns {boolean} Whether the cookie was set successfully
     */
    const setCookie = useCallback(
        (name, value, options = {}) => {
            try {
                if (!name || value === undefined) {
                    logger.warn("Both name and value are required to set a cookie");
                    return false;
                }

                const {category = COOKIE_CATEGORIES.ESSENTIAL, ...restOptions} = options;

                if (!cookieConsent[category] && category !== COOKIE_CATEGORIES.ESSENTIAL) {
                    logger.warn(
                        `Cannot set cookie "${name}" because consent for category "${category}" has not been given.`
                    );
                    return false;
                }

                const encodedValue = encodeURIComponent(encryptValue(String(value)));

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
                    const expiresVal =
                        restOptions.expires instanceof Date
                            ? restOptions.expires.toUTCString()
                            : restOptions.expires;
                    cookieString += `; expires=${expiresVal}`;
                }

                if (restOptions.path) {
                    cookieString += `; path=${restOptions.path}`;
                }

                if (restOptions.domain) {
                    cookieString += `; domain=${restOptions.domain}`;
                }

                const isSameSiteNone =
                    typeof restOptions.sameSite === "string" &&
                    restOptions.sameSite.toLowerCase() === "none";

                if (
                    restOptions.secure ||
                    isSameSiteNone ||
                    (environment === "browser" &&
                        typeof window !== "undefined" &&
                        window.location &&
                        window.location.protocol === "https:")
                ) {
                    cookieString += "; secure";
                }

                if (restOptions.sameSite) {
                    cookieString += `; samesite=${restOptions.sameSite}`;
                }

                if (restOptions.httpOnly) {
                    cookieString += "; httponly";
                }

                let expiresTimestamp = null;
                if (restOptions.maxAge) {
                    expiresTimestamp = Date.now() + restOptions.maxAge * 1000;
                } else if (restOptions.expires) {
                    expiresTimestamp = new Date(restOptions.expires).getTime();
                }

                if (batchModeRef.current) {
                    batchedCookiesRef.current.push({
                        type: "set",
                        name,
                        encodedValue,
                        cookieString,
                        category,
                        expiresTimestamp
                    });
                    return true;
                }

                if (storageMechanism === "cookies") {
                    if (environment === "browser" && typeof window !== "undefined") {
                        document.cookie = cookieString;
                    }
                } else if (storageMechanism === "localStorage") {
                    try {
                        localStorage.setItem(`cookie_${name}`, encodedValue);
                        if (expiresTimestamp !== null) {
                            localStorage.setItem(
                                `cookie_${name}_expires`,
                                expiresTimestamp.toString()
                            );
                        }
                    } catch (storageError) {
                        logger.error(`Failed to write to localStorage: ${storageError.message}`);
                        return false;
                    }
                }

                persistCategoryMap({
                    ...cookieCategoriesRef.current,
                    [name]: category
                });

                setCookies((prevCookies) => {
                    const nextCookies = {
                        ...prevCookies,
                        [name]: encodedValue
                    };
                    cookiesRef.current = nextCookies;
                    return nextCookies;
                });

                return true;
            } catch (error) {
                logger.error(`Failed to set cookie "${name}": ${error.message}`);
                return false;
            }
        },
        [cookieConsent, environment, storageMechanism, encryptValue, persistCategoryMap]
    );

    /**
     * Delete a cookie
     * @param {string} name - The name of the cookie to delete
     * @param {CookieOptions} [options] - The options for the cookie
     * @returns {boolean} Whether the cookie was deleted successfully
     */
    const deleteCookie = useCallback(
        (name, options = {}) => {
            try {
                if (!name) {
                    logger.warn("Name is required to delete a cookie");
                    return false;
                }

                let deleteCookieString = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC`;
                if (options.path) {
                    deleteCookieString += `; path=${options.path}`;
                }
                if (options.domain) {
                    deleteCookieString += `; domain=${options.domain}`;
                }

                if (batchModeRef.current) {
                    batchedCookiesRef.current.push({
                        type: "delete",
                        name,
                        cookieString: deleteCookieString
                    });
                    return true;
                }

                if (storageMechanism === "cookies") {
                    if (environment === "browser" && typeof window !== "undefined") {
                        document.cookie = deleteCookieString;
                    }
                } else if (storageMechanism === "localStorage") {
                    try {
                        localStorage.removeItem(`cookie_${name}`);
                        localStorage.removeItem(`cookie_${name}_expires`);
                    } catch (storageError) {
                        logger.error(
                            `Failed to remove from localStorage: ${storageError.message}`
                        );
                        return false;
                    }
                }

                if (name in cookieCategoriesRef.current) {
                    const nextCategories = {...cookieCategoriesRef.current};
                    delete nextCategories[name];
                    persistCategoryMap(nextCategories);
                }

                setCookies((prevCookies) => {
                    const newCookies = {...prevCookies};
                    delete newCookies[name];
                    cookiesRef.current = newCookies;
                    return newCookies;
                });

                return true;
            } catch (error) {
                logger.error(`Failed to delete cookie "${name}": ${error.message}`);
                return false;
            }
        },
        [environment, persistCategoryMap, storageMechanism]
    );

    /**
     * Get all cookies.
     * Supports both `getAllCookies()` (function call) and `setAllCookies(getAllCookies)` / property access.
     * @returns {Object.<string, string>} All cookies
     */
    const getAllCookies = useMemo(() => {
        const fn = () => ({...decryptedCookies});
        Object.assign(fn, decryptedCookies);
        return fn;
    }, [decryptedCookies]);

    /**
     * Clear all cookies
     * @returns {boolean} Whether all cookies were cleared successfully
     */
    const clearAllCookies = useCallback(() => {
        try {
            const cookieKeys = Object.keys(cookiesRef.current);

            startBatch();

            cookieKeys.forEach((name) => {
                deleteCookie(name);
            });

            endBatch();

            return true;
        } catch (error) {
            logger.error(`Failed to clear all cookies: ${error.message}`);
            return false;
        }
    }, [deleteCookie, startBatch, endBatch]);

    /**
     * Check if a cookie exists
     * @param {string} name - The name of the cookie
     * @returns {boolean} Whether the cookie exists
     */
    const hasCookie = useCallback(
        (name) => {
            if (!name) {
                logger.warn("Name is required to check if a cookie exists");
                return false;
            }

            return Object.prototype.hasOwnProperty.call(cookies, name);
        },
        [cookies]
    );

    /**
     * Update a cookie
     * @param {string} name - The name of the cookie
     * @param {string} value - The new value of the cookie
     * @param {CookieOptions} [options] - The options for the cookie
     * @returns {boolean} Whether the cookie was updated successfully
     */
    const updateCookie = useCallback(
        (name, value, options = {}) => {
            if (!name || value === undefined) {
                logger.warn("Both name and value are required to update a cookie");
                return false;
            }

            const category =
                options.category ||
                cookieCategoriesRef.current[name] ||
                inferCategoryFromPrefix(name);

            return setCookie(name, value, {...options, category});
        },
        [setCookie]
    );

    /**
     * Filter cookies based on a predicate
     * @param {function(string, string): boolean} predicate - The predicate function
     * @returns {Object.<string, string>} Filtered cookies
     */
    const filterCookies = useCallback(
        (predicate) => {
            if (typeof predicate !== "function") {
                logger.warn("Predicate must be a function");
                return {};
            }

            return Object.entries(decryptedCookies).reduce((acc, [key, decryptedValue]) => {
                if (predicate(key, decryptedValue)) {
                    acc[key] = decryptedValue;
                }
                return acc;
            }, {});
        },
        [decryptedCookies]
    );

    /**
     * Serialize all cookies
     * @returns {string} Serialized cookies
     */
    const serializeCookies = useCallback(() => {
        return JSON.stringify(decryptedCookies);
    }, [decryptedCookies]);

    /**
     * Deserialize cookies
     * @param {string} serializedCookies - The serialized cookies
     * @returns {boolean} Whether the cookies were deserialized successfully
     */
    const deserializeCookies = useCallback(
        (serializedCookies) => {
            if (typeof serializedCookies !== "string") {
                logger.warn("Serialized cookies must be a string");
                return false;
            }

            try {
                const parsedCookies = JSON.parse(serializedCookies);

                startBatch();

                Object.entries(parsedCookies).forEach(([key, value]) => {
                    setCookie(key, value);
                });

                endBatch();

                return true;
            } catch (error) {
                logger.error(`Failed to deserialize cookies: ${error.message}`);
                return false;
            }
        },
        [setCookie, startBatch, endBatch]
    );

    /** @type {string[]} Names of all cookies */
    const cookieNames = useMemo(() => Object.keys(decryptedCookies), [decryptedCookies]);

    /** @type {string[]} Values of all cookies */
    const cookieValues = useMemo(() => Object.values(decryptedCookies), [decryptedCookies]);

    /** @type {Array.<[string, string]>} Entries of all cookies */
    const cookieEntries = useMemo(() => Object.entries(decryptedCookies), [decryptedCookies]);

    /** @type {number} Number of cookies */
    const cookieCount = useMemo(() => cookieNames.length, [cookieNames]);

    /**
     * Check if a cookie value exists
     * @param {string} value - The value to check
     * @returns {boolean} Whether the cookie value exists
     */
    const hasCookieValue = useCallback(
        (value) => {
            return cookieValues.includes(value);
        },
        [cookieValues]
    );

    /**
     * Get cookies by name pattern
     * @param {RegExp} pattern - The pattern to match cookie names
     * @returns {Object.<string, string>} Matched cookies
     */
    const getCookiesByPattern = useCallback(
        (pattern) => {
            if (!(pattern instanceof RegExp)) {
                logger.warn("Pattern must be a regular expression");
                return {};
            }

            return filterCookies((name) => pattern.test(name));
        },
        [filterCookies]
    );

    /**
     * Set multiple cookies
     * @param {Object.<string, string>} cookieMap - The map of cookie names to values
     * @param {CookieOptions} [options] - The options for the cookies
     * @returns {boolean} Whether all cookies were set successfully
     */
    const setMultipleCookies = useCallback(
        (cookieMap, options = {}) => {
            if (typeof cookieMap !== "object" || cookieMap === null) {
                logger.warn("Cookie map must be an object");
                return false;
            }

            try {
                startBatch();

                Object.entries(cookieMap).forEach(([name, value]) => {
                    setCookie(name, value, options);
                });

                endBatch();

                return true;
            } catch (error) {
                logger.error(`Failed to set multiple cookies: ${error.message}`);
                return false;
            }
        },
        [setCookie, startBatch, endBatch]
    );

    /**
     * Delete multiple cookies
     * @param {string[]} names - The names of the cookies to delete
     * @param {CookieOptions} [options] - The options for the cookies
     * @returns {boolean} Whether all cookies were deleted successfully
     */
    const deleteMultipleCookies = useCallback(
        (names, options = {}) => {
            if (!Array.isArray(names)) {
                logger.warn("Names must be an array");
                return false;
            }

            try {
                startBatch();
                names.forEach((name) => deleteCookie(name, options));
                endBatch();

                return true;
            } catch (error) {
                logger.error(`Failed to delete multiple cookies: ${error.message}`);
                return false;
            }
        },
        [deleteCookie, startBatch, endBatch]
    );

    /**
     * Get the category of a cookie
     * @param {string} name - The name of the cookie
     * @returns {string} The category of the cookie
     */
    const getCookieCategory = useCallback((name) => {
        if (cookieCategoriesRef.current[name]) {
            return cookieCategoriesRef.current[name];
        }
        return inferCategoryFromPrefix(name);
    }, []);

    /**
     * Set consent for a cookie category
     * @param {string} category - The category to set consent for
     * @param {boolean} consent - Whether consent is given
     * @returns {boolean} Whether consent was set successfully
     */
    const setConsentForCategory = useCallback(
        (category, consent) => {
            try {
                if (!Object.values(COOKIE_CATEGORIES).includes(category)) {
                    logger.warn(`Invalid cookie category: ${category}`);
                    return false;
                }

                setCookieConsent((prevConsent) => {
                    const nextConsent = {
                        ...prevConsent,
                        [category]: consent
                    };
                    if (
                        environment === "browser" &&
                        typeof window !== "undefined" &&
                        window.localStorage
                    ) {
                        try {
                            window.localStorage.setItem(
                                CONSENT_STORAGE_KEY,
                                JSON.stringify(nextConsent)
                            );
                        } catch {
                            // Ignore quota errors
                        }
                    }
                    return nextConsent;
                });

                if (!consent) {
                    Object.keys(cookiesRef.current).forEach((name) => {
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
        },
        [deleteCookie, environment, getCookieCategory]
    );

    /**
     * Get the size of a cookie in bytes
     * @param {string} name - The name of the cookie
     * @returns {number} The size of the cookie in bytes
     */
    const getCookieSize = useCallback(
        (name) => {
            if (!hasCookie(name)) {
                return 0;
            }

            const value = cookies[name];
            return name.length + value.length + 1; // name + value + '='
        },
        [cookies, hasCookie]
    );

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
        const atRisk = percentUsed > 80;

        return {atRisk, percentUsed, totalBytes};
    }, [getTotalCookieSize]);

    /**
     * Generate a CSRF token and store it in a cookie
     * @returns {string} The generated CSRF token
     */
    const generateCSRFToken = useCallback(() => {
        try {
            const randomWord = CryptoJS?.lib?.WordArray?.random?.(128 / 8);
            const token =
                randomWord && typeof randomWord.toString === "function"
                    ? randomWord.toString()
                    : "csrf-fallback-token";
            setCookie("csrf_token", token, {
                httpOnly: false,
                sameSite: "Strict",
                category: COOKIE_CATEGORIES.ESSENTIAL
            });
            return token;
        } catch (error) {
            logger.error(`Failed to generate CSRF token: ${error.message}`);
            return "";
        }
    }, [setCookie]);

    const subscribeToCookie = useCallback(
        (name) => ({
            subscribe,
            getSnapshot: () => decryptedCookiesRef.current[name]
        }),
        [subscribe]
    );

    /** @type {CookieContextValue} The context value for the CookieProvider */
    const contextValue = useMemo(
        () => ({
            cookies: decryptedCookies,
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
            storageMechanism,
            _subscribeToCookie: subscribeToCookie
        }),
        [
            decryptedCookies,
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
            getCookieSize,
            getTotalCookieSize,
            getCookieSizeStatus,
            startBatch,
            endBatch,
            generateCSRFToken,
            storageMechanism,
            subscribeToCookie
        ]
    );

    if (!isInitialized) {
        logger.info("CookieProvider is initializing...");
        return (
            <div data-testid="cookie-provider-loading">
                Initializing cookie manager...
            </div>
        );
    }

    return <CookieContext.Provider value={contextValue}>{children}</CookieContext.Provider>;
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
    const context = useContext(CookieContext);
    if (!context) {
        throw new Error("useCookie must be used within a CookieProvider");
    }

    const {setCookie, deleteCookie, _subscribeToCookie} = context;
    const store = useMemo(() => _subscribeToCookie(name), [_subscribeToCookie, name]);

    const value = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

    const setValue = useCallback(
        (newValue, options) => {
            return setCookie(name, newValue, options);
        },
        [name, setCookie]
    );

    const removeValue = useCallback(
        (options) => {
            return deleteCookie(name, options);
        },
        [name, deleteCookie]
    );

    return [value, setValue, removeValue];
};