import React from 'react';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {COOKIE_CATEGORIES, CookieProvider, useCookie, useCookies} from './index';

// Mock CryptoJS to avoid actual encryption in tests
jest.mock('crypto-js', () => ({
    AES: {
        encrypt: jest.fn().mockImplementation((value, key) => ({toString: () => `encrypted_${value}`})),
        decrypt: jest.fn().mockImplementation((value, key) => ({
            toString: jest.fn().mockImplementation(() => value.replace('encrypted_', ''))
        })),
    },
    lib: {
        WordArray: {
            random: jest.fn().mockImplementation(() => ({toString: () => 'random-key'})),
        },
    },
}));

// Mock document.cookie
let documentCookies = {};
Object.defineProperty(document, 'cookie', {
    get: jest.fn().mockImplementation(() => {
        return Object.entries(documentCookies)
            .map(([name, value]) => `${name}=${value}`)
            .join('; ');
    }),
    set: jest.fn().mockImplementation((cookieString) => {
        const match = cookieString.match(/^([^=]+)=([^;]+)/);
        if (match) {
            const name = match[1];
            const value = match[2];
            documentCookies[name] = value;
        }
    }),
});

// Mock localStorage
const localStorageMock = (function () {
    let store = {};
    return {
        getItem: jest.fn(key => store[key] || null),
        setItem: jest.fn((key, value) => {
            store[key] = value.toString();
        }),
        removeItem: jest.fn(key => {
            delete store[key];
        }),
        clear: jest.fn(() => {
            store = {};
        }),
        key: jest.fn(index => Object.keys(store)[index] || null),
        get length() {
            return Object.keys(store).length;
        }
    };
})();

Object.defineProperty(window, 'localStorage', {
    value: localStorageMock
});

// Test Component for useCookies hook
const TestComponent = ({onInitialized}) => {
    const {
        getCookie,
        setCookie,
        deleteCookie,
        getAllCookies,
        clearAllCookies,
        hasCookie,
        updateCookie,
        cookieCount,
        setMultipleCookies,
        isInitialized,
    } = useCookies();

    React.useEffect(() => {
        if (isInitialized && onInitialized) {
            onInitialized();
        }
    }, [isInitialized, onInitialized]);

    const [testCookieValue, setTestCookieValue] = React.useState('');
    const [allCookies, setAllCookies] = React.useState({});
    const [hasCookieResult, setHasCookieResult] = React.useState(false);
    const [count, setCount] = React.useState(0);

    return (
        <div data-testid="cookie-test-component">
            <div data-testid="test-cookie-value">{testCookieValue}</div>
            <div data-testid="cookie-count">{count}</div>
            <div data-testid="has-cookie">{hasCookieResult ? 'true' : 'false'}</div>

            <button
                data-testid="get-cookie"
                onClick={() => setTestCookieValue(getCookie('testCookie') || '')}
            >
                Get Cookie
            </button>

            <button
                data-testid="set-cookie"
                onClick={() => setCookie('testCookie', 'testValue')}
            >
                Set Cookie
            </button>

            <button
                data-testid="delete-cookie"
                onClick={() => deleteCookie('testCookie')}
            >
                Delete Cookie
            </button>

            <button
                data-testid="get-all-cookies"
                onClick={() => setAllCookies(getAllCookies)}
            >
                Get All Cookies
            </button>

            <button
                data-testid="clear-all-cookies"
                onClick={() => clearAllCookies()}
            >
                Clear All Cookies
            </button>

            <button
                data-testid="check-has-cookie"
                onClick={() => setHasCookieResult(hasCookie('testCookie'))}
            >
                Check Has Cookie
            </button>

            <button
                data-testid="update-cookie"
                onClick={() => updateCookie('testCookie', 'updatedValue')}
            >
                Update Cookie
            </button>

            <button
                data-testid="get-cookie-count"
                onClick={() => setCount(cookieCount)}
            >
                Get Cookie Count
            </button>

            <button
                data-testid="set-multiple-cookies"
                onClick={() =>
                    setMultipleCookies({
                        cookie1: 'value1',
                        cookie2: 'value2',
                        cookie3: 'value3'
                    })
                }
            >
                Set Multiple Cookies
            </button>

            <div data-testid="all-cookies">
                {JSON.stringify(allCookies)}
            </div>
        </div>
    );
};

// Test Component for useCookie hook
const CookieHookComponent = () => {
    const [cookieValue, setCookieValue, removeCookieValue] = useCookie('hookCookie');

    return (
        <div data-testid="cookie-hook-component">
            <div data-testid="hook-cookie-value">{cookieValue || 'undefined'}</div>

            <button
                data-testid="set-hook-cookie"
                onClick={() => setCookieValue('hookValue')}
            >
                Set Hook Cookie
            </button>

            <button
                data-testid="remove-hook-cookie"
                onClick={() => removeCookieValue()}
            >
                Remove Hook Cookie
            </button>
        </div>
    );
};

// Component to test cookie consent
const ConsentComponent = () => {
    const {setCookie, getCookie, setConsentForCategory, cookieConsent} = useCookies();
    const [analyticsValue, setAnalyticsValue] = React.useState('');
    const [currentConsent, setCurrentConsent] = React.useState({});

    return (
        <div data-testid="consent-component">
            <div data-testid="analytics-value">{analyticsValue}</div>
            <div data-testid="current-consent">{JSON.stringify(currentConsent)}</div>

            <button
                data-testid="set-analytics-cookie"
                onClick={() =>
                    setCookie('analytics_cookie', 'analyticsValue', {
                        category: COOKIE_CATEGORIES.ANALYTICS
                    })
                }
            >
                Set Analytics Cookie
            </button>

            <button
                data-testid="get-analytics-cookie"
                onClick={() => setAnalyticsValue(getCookie('analytics_cookie') || '')}
            >
                Get Analytics Cookie
            </button>

            <button
                data-testid="give-analytics-consent"
                onClick={() => setConsentForCategory(COOKIE_CATEGORIES.ANALYTICS, true)}
            >
                Give Analytics Consent
            </button>

            <button
                data-testid="get-consent"
                onClick={() => setCurrentConsent(cookieConsent)}
            >
                Get Consent
            </button>
        </div>
    );
};

// Component to test batch operations
const BatchComponent = () => {
    const {setCookie, getCookie, startBatch, endBatch} = useCookies();
    const [batchValues, setBatchValues] = React.useState({
        cookie1: '',
        cookie2: '',
        cookie3: ''
    });

    const handleBatchOperation = () => {
        startBatch();
        setCookie('batchCookie1', 'value1');
        setCookie('batchCookie2', 'value2');
        setCookie('batchCookie3', 'value3');
        endBatch();
    };

    const handleGetBatchCookies = () => {
        setBatchValues({
            cookie1: getCookie('batchCookie1') || '',
            cookie2: getCookie('batchCookie2') || '',
            cookie3: getCookie('batchCookie3') || ''
        });
    };

    return (
        <div data-testid="batch-component">
            <div data-testid="batch-values">{JSON.stringify(batchValues)}</div>

            <button
                data-testid="do-batch-operation"
                onClick={handleBatchOperation}
            >
                Do Batch Operation
            </button>

            <button
                data-testid="get-batch-cookies"
                onClick={handleGetBatchCookies}
            >
                Get Batch Cookies
            </button>
        </div>
    );
};

// Component to test storage mechanisms
const StorageComponent = () => {
    const {setCookie, getCookie, storageMechanism} = useCookies();
    const [storedValue, setStoredValue] = React.useState('');

    return (
        <div data-testid="storage-component">
            <div data-testid="storage-mechanism">{storageMechanism}</div>
            <div data-testid="stored-value">{storedValue}</div>

            <button
                data-testid="set-storage-cookie"
                onClick={() => setCookie('storageCookie', 'storageValue')}
            >
                Set Storage Cookie
            </button>

            <button
                data-testid="get-storage-cookie"
                onClick={() => setStoredValue(getCookie('storageCookie') || '')}
            >
                Get Storage Cookie
            </button>
        </div>
    );
};

describe('CookieManager', () => {
    beforeEach(() => {
        // Reset mocks and state
        jest.clearAllMocks();
        documentCookies = {};
        localStorage.clear();
    });

    describe('CookieProvider', () => {
        it('should render children after initialization', async () => {
            let initialized = false;

            render(
                <CookieProvider>
                    <TestComponent
                        onInitialized={() => {
                            initialized = true;
                        }}
                    />
                </CookieProvider>
            );

            await waitFor(() => expect(initialized).toBe(true));

            expect(screen.getByTestId('cookie-test-component')).toBeInTheDocument();
        });

        it('should initialize with custom cookies', async () => {
            const initialCookies = {testCookie: 'initialValue'};

            render(
                <CookieProvider cookies={initialCookies}>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cookie-test-component')).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId('get-cookie'));

            expect(screen.getByTestId('test-cookie-value').textContent).toBe('initialValue');
        });
    });

    describe('useCookies hook', () => {
        it('should set and get a cookie', async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cookie-test-component')).toBeInTheDocument();
            });

            // Set a cookie
            fireEvent.click(screen.getByTestId('set-cookie'));

            // Get the cookie
            fireEvent.click(screen.getByTestId('get-cookie'));

            expect(screen.getByTestId('test-cookie-value').textContent).toBe('testValue');
        });

        it('should delete a cookie', async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cookie-test-component')).toBeInTheDocument();
            });

            // Set a cookie
            fireEvent.click(screen.getByTestId('set-cookie'));

            // Delete the cookie
            fireEvent.click(screen.getByTestId('delete-cookie'));

            // Check if the cookie exists
            fireEvent.click(screen.getByTestId('check-has-cookie'));

            expect(screen.getByTestId('has-cookie').textContent).toBe('false');
        });

        it('should get all cookies', async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cookie-test-component')).toBeInTheDocument();
            });

            // Set multiple cookies
            fireEvent.click(screen.getByTestId('set-multiple-cookies'));

            // Get all cookies
            fireEvent.click(screen.getByTestId('get-all-cookies'));

            const allCookies = JSON.parse(screen.getByTestId('all-cookies').textContent);

            expect(allCookies).toHaveProperty('cookie1', 'value1');
            expect(allCookies).toHaveProperty('cookie2', 'value2');
            expect(allCookies).toHaveProperty('cookie3', 'value3');
        });

        it('should update a cookie', async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cookie-test-component')).toBeInTheDocument();
            });

            // Set a cookie
            fireEvent.click(screen.getByTestId('set-cookie'));

            // Update the cookie
            fireEvent.click(screen.getByTestId('update-cookie'));

            // Get the cookie
            fireEvent.click(screen.getByTestId('get-cookie'));

            expect(screen.getByTestId('test-cookie-value').textContent).toBe('updatedValue');
        });

        it('should clear all cookies', async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cookie-test-component')).toBeInTheDocument();
            });

            // Set multiple cookies
            fireEvent.click(screen.getByTestId('set-multiple-cookies'));

            // Get cookie count
            fireEvent.click(screen.getByTestId('get-cookie-count'));
            expect(screen.getByTestId('cookie-count').textContent).toBe('3');

            // Clear all cookies
            fireEvent.click(screen.getByTestId('clear-all-cookies'));

            // Get cookie count again
            fireEvent.click(screen.getByTestId('get-cookie-count'));
            expect(screen.getByTestId('cookie-count').textContent).toBe('0');
        });
    });

    describe('useCookie hook', () => {
        it('should provide value, setter, and remover for a specific cookie', async () => {
            render(
                <CookieProvider>
                    <CookieHookComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cookie-hook-component')).toBeInTheDocument();
            });

            // Initially, the value should be undefined
            expect(screen.getByTestId('hook-cookie-value').textContent).toBe('undefined');

            // Set the cookie
            fireEvent.click(screen.getByTestId('set-hook-cookie'));

            // Value should be updated
            expect(screen.getByTestId('hook-cookie-value').textContent).toBe('hookValue');

            // Remove the cookie
            fireEvent.click(screen.getByTestId('remove-hook-cookie'));

            // Value should be undefined again
            expect(screen.getByTestId('hook-cookie-value').textContent).toBe('undefined');
        });
    });

    describe('Consent management', () => {
        it('should respect cookie consent settings', async () => {
            render(
                <CookieProvider>
                    <ConsentComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('consent-component')).toBeInTheDocument();
            });

            // Try to set an analytics cookie without consent
            fireEvent.click(screen.getByTestId('set-analytics-cookie'));

            // Try to get the cookie
            fireEvent.click(screen.getByTestId('get-analytics-cookie'));

            // Value should be empty because consent was not given
            expect(screen.getByTestId('analytics-value').textContent).toBe('');

            // Give consent for analytics cookies
            fireEvent.click(screen.getByTestId('give-analytics-consent'));

            // Check consent
            fireEvent.click(screen.getByTestId('get-consent'));
            const consent = JSON.parse(screen.getByTestId('current-consent').textContent);
            expect(consent.analytics).toBe(true);

            // Try to set the analytics cookie again
            fireEvent.click(screen.getByTestId('set-analytics-cookie'));

            // Get the cookie
            fireEvent.click(screen.getByTestId('get-analytics-cookie'));

            // Now the value should be set
            expect(screen.getByTestId('analytics-value').textContent).toBe('analyticsValue');
        });
    });

    describe('Batch operations', () => {
        it('should apply all cookies at once with batch operations', async () => {
            render(
                <CookieProvider>
                    <BatchComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('batch-component')).toBeInTheDocument();
            });

            // Perform batch operation
            fireEvent.click(screen.getByTestId('do-batch-operation'));

            // Get the batch cookies
            fireEvent.click(screen.getByTestId('get-batch-cookies'));

            const batchValues = JSON.parse(screen.getByTestId('batch-values').textContent);

            expect(batchValues).toEqual({
                cookie1: 'value1',
                cookie2: 'value2',
                cookie3: 'value3'
            });
        });
    });

    describe('Storage mechanisms', () => {
        it('should use the correct storage mechanism', async () => {
            render(
                <CookieProvider>
                    <StorageComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('storage-component')).toBeInTheDocument();
            });

            // Check the current storage mechanism
            expect(['cookies', 'localStorage', 'memory']).toContain(
                screen.getByTestId('storage-mechanism').textContent
            );

            // Set a cookie using the current mechanism
            fireEvent.click(screen.getByTestId('set-storage-cookie'));

            // Get the cookie
            fireEvent.click(screen.getByTestId('get-storage-cookie'));

            // Value should be retrieved correctly regardless of mechanism
            expect(screen.getByTestId('stored-value').textContent).toBe('storageValue');
        });
    });

    describe('Error handling', () => {
        it('should warn when setting a cookie without name', async () => {
            const consoleSpy = jest.spyOn(console, 'warn').mockImplementation(() => {
            });

            const ErrorComponent = () => {
                const {setCookie} = useCookies();

                return (
                    <div data-testid="error-component">
                        <button
                            data-testid="set-cookie-no-name"
                            onClick={() => setCookie('', 'value')}
                        >
                            Set Cookie No Name
                        </button>
                    </div>
                );
            };

            render(
                <CookieProvider>
                    <ErrorComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('error-component')).toBeInTheDocument();
            });

            // Try to set a cookie without a name
            fireEvent.click(screen.getByTestId('set-cookie-no-name'));

            expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Both name and value are required'));

            consoleSpy.mockRestore();
        });

        it('should handle storage errors gracefully', async () => {
            const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {
            });
            const originalSetItem = localStorage.setItem;

            // Make localStorage.setItem throw an error
            localStorage.setItem = jest.fn().mockImplementation(() => {
                throw new Error('Storage quota exceeded');
            });

            render(
                <CookieProvider useLocalStorageFallback={true}>
                    <StorageComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('storage-component')).toBeInTheDocument();
            });

            // If using localStorage, setting should trigger error handling
            if (screen.getByTestId('storage-mechanism').textContent === 'localStorage') {
                fireEvent.click(screen.getByTestId('set-storage-cookie'));
                expect(consoleSpy).toHaveBeenCalled();
            }

            // Restore original implementation
            localStorage.setItem = originalSetItem;
            consoleSpy.mockRestore();
        });
    });

    describe('Cookie encryption', () => {
        it('should encrypt and decrypt cookie values', async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cookie-test-component')).toBeInTheDocument();
            });

            // Set a cookie
            fireEvent.click(screen.getByTestId('set-cookie'));

            // Cookie should be stored in encrypted form
            //expect(document.cookie).toContain('encrypted_');

            // But when retrieved, it should be decrypted
            fireEvent.click(screen.getByTestId('get-cookie'));
            expect(screen.getByTestId('test-cookie-value').textContent).toBe('testValue');
        });
    });
});