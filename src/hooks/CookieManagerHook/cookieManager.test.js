import React from "react";
import {fireEvent, render, screen, waitFor} from "@testing-library/react";
import CryptoJS from "crypto-js";
import {COOKIE_CATEGORIES, CookieProvider, useCookie, useCookies} from "./index";

// Mock CryptoJS to avoid actual encryption in tests
jest.mock("crypto-js", () => ({
    AES: {
        encrypt: jest.fn(),
        decrypt: jest.fn()
    },
    enc: {
        Utf8: "utf8"
    },
    lib: {
        WordArray: {
            random: jest.fn()
        }
    }
}));

// Mock document.cookie
let documentCookies = {};
const setupDocumentCookieMock = () => {
    Object.defineProperty(document, "cookie", {
        configurable: true,
        get: jest.fn().mockImplementation(() => {
            return Object.entries(documentCookies)
                .map(([name, value]) => `${name}=${value}`)
                .join("; ");
        }),
        set: jest.fn().mockImplementation((cookieString) => {
            const parts = cookieString.split(";").map((part) => part.trim());
            const [nameValue, ...attrs] = parts;
            const match = nameValue.match(/^([^=]+)=(.*)/);
            if (!match) return;

            const name = match[1];
            const value = match[2];

            const isExpired = attrs.some((attr) => {
                const lower = attr.toLowerCase();
                if (lower.startsWith("expires=")) {
                    const expTime = new Date(attr.slice(8)).getTime();
                    return expTime <= Date.now();
                }
                return false;
            });

            if (isExpired) {
                delete documentCookies[name];
            } else {
                documentCookies[name] = value;
            }
        })
    });
};

// Mock localStorage
let localStorageStore = {};
const localStorageMock = {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
    clear: jest.fn(),
    key: jest.fn(),
    get length() {
        return Object.keys(localStorageStore).length;
    }
};

Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: localStorageMock
});

const setupMocks = () => {
    // Re-apply implementations before each test because CRA's resetMocks: true clears jest.fn()
    CryptoJS.AES.encrypt.mockImplementation((value) => ({
        toString: () => `encrypted_${value}`
    }));
    CryptoJS.AES.decrypt.mockImplementation((value) => ({
        toString: () => String(value).replace("encrypted_", "")
    }));
    CryptoJS.lib.WordArray.random.mockImplementation(() => ({
        toString: () => "random-key"
    }));

    localStorageStore = {};
    localStorageMock.getItem.mockImplementation((key) => localStorageStore[key] || null);
    localStorageMock.setItem.mockImplementation((key, value) => {
        localStorageStore[key] = value.toString();
    });
    localStorageMock.removeItem.mockImplementation((key) => {
        delete localStorageStore[key];
    });
    localStorageMock.clear.mockImplementation(() => {
        localStorageStore = {};
    });
    localStorageMock.key.mockImplementation(
        (index) => Object.keys(localStorageStore)[index] || null
    );

    documentCookies = {};
    setupDocumentCookieMock();
};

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
        isInitialized
    } = useCookies();

    React.useEffect(() => {
        if (isInitialized && onInitialized) {
            onInitialized();
        }
    }, [isInitialized, onInitialized]);

    const [testCookieValue, setTestCookieValue] = React.useState("");
    const [allCookies, setAllCookies] = React.useState({});
    const [hasCookieResult, setHasCookieResult] = React.useState(false);
    const [count, setCount] = React.useState(0);

    return (
        <div data-testid="cookie-test-component">
            <div data-testid="test-cookie-value">{testCookieValue}</div>
            <div data-testid="cookie-count">{count}</div>
            <div data-testid="has-cookie">{hasCookieResult ? "true" : "false"}</div>

            <button
                data-testid="get-cookie"
                onClick={() => setTestCookieValue(getCookie("testCookie") || "")}
            >
                Get Cookie
            </button>

            <button
                data-testid="set-cookie"
                onClick={() => setCookie("testCookie", "testValue")}
            >
                Set Cookie
            </button>

            <button
                data-testid="delete-cookie"
                onClick={() => deleteCookie("testCookie")}
            >
                Delete Cookie
            </button>

            <button
                data-testid="get-all-cookies"
                onClick={() => setAllCookies(getAllCookies())}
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
                onClick={() => setHasCookieResult(hasCookie("testCookie"))}
            >
                Check Has Cookie
            </button>

            <button
                data-testid="update-cookie"
                onClick={() => updateCookie("testCookie", "updatedValue")}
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
                        cookie1: "value1",
                        cookie2: "value2",
                        cookie3: "value3"
                    })
                }
            >
                Set Multiple Cookies
            </button>

            <div data-testid="all-cookies">{JSON.stringify(allCookies)}</div>
        </div>
    );
};

// Test Component for useCookie hook
const CookieHookComponent = () => {
    const [cookieValue, setCookieValue, removeCookieValue] = useCookie("hookCookie");

    return (
        <div data-testid="cookie-hook-component">
            <div data-testid="hook-cookie-value">{cookieValue || "undefined"}</div>

            <button
                data-testid="set-hook-cookie"
                onClick={() => setCookieValue("hookValue")}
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
    const [analyticsValue, setAnalyticsValue] = React.useState("");
    const [currentConsent, setCurrentConsent] = React.useState({});

    return (
        <div data-testid="consent-component">
            <div data-testid="analytics-value">{analyticsValue}</div>
            <div data-testid="current-consent">{JSON.stringify(currentConsent)}</div>

            <button
                data-testid="set-analytics-cookie"
                onClick={() =>
                    setCookie("analytics_cookie", "analyticsValue", {
                        category: COOKIE_CATEGORIES.ANALYTICS
                    })
                }
            >
                Set Analytics Cookie
            </button>

            <button
                data-testid="get-analytics-cookie"
                onClick={() => setAnalyticsValue(getCookie("analytics_cookie") || "")}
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
        cookie1: "",
        cookie2: "",
        cookie3: ""
    });

    const handleBatchOperation = () => {
        startBatch();
        setCookie("batchCookie1", "value1");
        setCookie("batchCookie2", "value2");
        setCookie("batchCookie3", "value3");
        endBatch();
    };

    const handleGetBatchCookies = () => {
        setBatchValues({
            cookie1: getCookie("batchCookie1") || "",
            cookie2: getCookie("batchCookie2") || "",
            cookie3: getCookie("batchCookie3") || ""
        });
    };

    return (
        <div data-testid="batch-component">
            <div data-testid="batch-values">{JSON.stringify(batchValues)}</div>

            <button data-testid="do-batch-operation" onClick={handleBatchOperation}>
                Do Batch Operation
            </button>

            <button data-testid="get-batch-cookies" onClick={handleGetBatchCookies}>
                Get Batch Cookies
            </button>
        </div>
    );
};

// Component to test storage mechanisms
const StorageComponent = () => {
    const {setCookie, getCookie, storageMechanism} = useCookies();
    const [storedValue, setStoredValue] = React.useState("");

    return (
        <div data-testid="storage-component">
            <div data-testid="storage-mechanism">{storageMechanism}</div>
            <div data-testid="stored-value">{storedValue}</div>

            <button
                data-testid="set-storage-cookie"
                onClick={() => setCookie("storageCookie", "storageValue")}
            >
                Set Storage Cookie
            </button>

            <button
                data-testid="get-storage-cookie"
                onClick={() => setStoredValue(getCookie("storageCookie") || "")}
            >
                Get Storage Cookie
            </button>
        </div>
    );
};

describe("CookieManager", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        setupMocks();
    });

    describe("CookieProvider", () => {
        it("should render children after initialization", async () => {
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

            expect(screen.getByTestId("cookie-test-component")).toBeInTheDocument();
        });

        it("should initialize with custom cookies", async () => {
            const initialCookies = {testCookie: "initialValue"};

            render(
                <CookieProvider cookies={initialCookies}>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("cookie-test-component")).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId("get-cookie"));

            expect(screen.getByTestId("test-cookie-value").textContent).toBe("initialValue");
        });
    });

    describe("useCookies hook", () => {
        it("should set and get a cookie", async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("cookie-test-component")).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId("set-cookie"));
            fireEvent.click(screen.getByTestId("get-cookie"));

            expect(screen.getByTestId("test-cookie-value").textContent).toBe("testValue");
        });

        it("should delete a cookie", async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("cookie-test-component")).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId("set-cookie"));
            fireEvent.click(screen.getByTestId("delete-cookie"));
            fireEvent.click(screen.getByTestId("check-has-cookie"));

            expect(screen.getByTestId("has-cookie").textContent).toBe("false");
        });

        it("should get all cookies", async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("cookie-test-component")).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId("set-multiple-cookies"));
            fireEvent.click(screen.getByTestId("get-all-cookies"));

            const allCookies = JSON.parse(screen.getByTestId("all-cookies").textContent);

            expect(allCookies).toHaveProperty("cookie1", "value1");
            expect(allCookies).toHaveProperty("cookie2", "value2");
            expect(allCookies).toHaveProperty("cookie3", "value3");
        });

        it("should update a cookie", async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("cookie-test-component")).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId("set-cookie"));
            fireEvent.click(screen.getByTestId("update-cookie"));
            fireEvent.click(screen.getByTestId("get-cookie"));

            expect(screen.getByTestId("test-cookie-value").textContent).toBe("updatedValue");
        });

        it("should clear all cookies", async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("cookie-test-component")).toBeInTheDocument();
            });
            fireEvent.click(screen.getByTestId("set-multiple-cookies"));
            fireEvent.click(screen.getByTestId("get-cookie-count"));
            expect(screen.getByTestId("cookie-count").textContent).toBe("3");

            fireEvent.click(screen.getByTestId("clear-all-cookies"));

            fireEvent.click(screen.getByTestId("get-cookie-count"));
            expect(screen.getByTestId("cookie-count").textContent).toBe("0");
        });
    });

    describe("useCookie hook", () => {
        it("should provide value, setter, and remover for a specific cookie", async () => {
            render(
                <CookieProvider>
                    <CookieHookComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("cookie-hook-component")).toBeInTheDocument();
            });

            expect(screen.getByTestId("hook-cookie-value").textContent).toBe("undefined");
            fireEvent.click(screen.getByTestId("set-hook-cookie"));
            expect(screen.getByTestId("hook-cookie-value").textContent).toBe("hookValue");
            fireEvent.click(screen.getByTestId("remove-hook-cookie"));
            expect(screen.getByTestId("hook-cookie-value").textContent).toBe("undefined");
        });
    });

    describe("Consent management", () => {
        it("should respect cookie consent settings", async () => {
            render(
                <CookieProvider>
                    <ConsentComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("consent-component")).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId("set-analytics-cookie"));
            fireEvent.click(screen.getByTestId("get-analytics-cookie"));

            expect(screen.getByTestId("analytics-value").textContent).toBe("");

            fireEvent.click(screen.getByTestId("give-analytics-consent"));

            fireEvent.click(screen.getByTestId("get-consent"));
            const consent = JSON.parse(screen.getByTestId("current-consent").textContent);
            expect(consent.analytics).toBe(true);

            fireEvent.click(screen.getByTestId("set-analytics-cookie"));

            fireEvent.click(screen.getByTestId("get-analytics-cookie"));
            expect(screen.getByTestId("analytics-value").textContent).toBe("analyticsValue");
        });
    });

    describe("Batch operations", () => {
        it("should apply all cookies at once with batch operations", async () => {
            render(
                <CookieProvider>
                    <BatchComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("batch-component")).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId("do-batch-operation"));
            fireEvent.click(screen.getByTestId("get-batch-cookies"));

            const batchValues = JSON.parse(screen.getByTestId("batch-values").textContent);

            expect(batchValues).toEqual({
                cookie1: "value1",
                cookie2: "value2",
                cookie3: "value3"
            });
        });
    });

    describe("Storage mechanisms", () => {
        it("should use the correct storage mechanism", async () => {
            render(
                <CookieProvider>
                    <StorageComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("storage-component")).toBeInTheDocument();
            });

            expect(["cookies", "localStorage", "memory"]).toContain(
                screen.getByTestId("storage-mechanism").textContent
            );

            fireEvent.click(screen.getByTestId("set-storage-cookie"));
            fireEvent.click(screen.getByTestId("get-storage-cookie"));

            expect(screen.getByTestId("stored-value").textContent).toBe("storageValue");
        });
    });

    describe("Error handling", () => {
        it("should warn when setting a cookie without name", async () => {
            const consoleSpy = jest.spyOn(console, "warn").mockImplementation(() => {
            });

            const ErrorComponent = () => {
                const {setCookie} = useCookies();

                return (
                    <div data-testid="error-component">
                        <button
                            data-testid="set-cookie-no-name"
                            onClick={() => setCookie("", "value")}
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
                expect(screen.getByTestId("error-component")).toBeInTheDocument();
            });
            fireEvent.click(screen.getByTestId("set-cookie-no-name"));
            expect(consoleSpy).toHaveBeenCalledWith(
                expect.stringContaining("Both name and value are required")
            );
            consoleSpy.mockRestore();
        });

        it("should handle storage errors gracefully", async () => {
            const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => {
            });

            // Disable document.cookie so CookieProvider deterministically uses localStorage
            Object.defineProperty(document, "cookie", {
                configurable: true,
                get: () => "",
                set: () => {
                }
            });

            localStorage.setItem.mockImplementation(() => {
                throw new Error("Storage quota exceeded");
            });

            render(
                <CookieProvider useLocalStorageFallback={true}>
                    <StorageComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("storage-mechanism").textContent).toBe("localStorage");
            });

            fireEvent.click(screen.getByTestId("set-storage-cookie"));
            expect(consoleSpy).toHaveBeenCalled();

            consoleSpy.mockRestore();
        });
    });

    describe("Cookie encryption", () => {
        it("should encrypt and decrypt cookie values", async () => {
            render(
                <CookieProvider>
                    <TestComponent/>
                </CookieProvider>
            );

            await waitFor(() => {
                expect(screen.getByTestId("cookie-test-component")).toBeInTheDocument();
            });

            fireEvent.click(screen.getByTestId("set-cookie"));
            fireEvent.click(screen.getByTestId("get-cookie"));
            expect(screen.getByTestId("test-cookie-value").textContent).toBe("testValue");
        });
    });
});