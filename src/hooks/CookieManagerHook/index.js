import React, {createContext, useContext, useEffect, useState} from "react";

const CookieContext = createContext();

export const CookieProvider = ({children, cookies: initialCookies = {}, environment = "browser"}) => {
    const [cookies, setCookies] = useState(() => {
        if (environment === "browser" && typeof window !== "undefined") {
            return parseCookies(document.cookie, initialCookies);
        } else {
            return initialCookies;
        }
    });

    useEffect(() => {
        const updateCookies = () => {
            setCookies((prevCookies) => ({
                ...prevCookies,
                ...parseCookies(document.cookie),
            }));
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

    const getCookie = (name) => {
        if (!name) {
            console.warn("Name is required to get a cookie");
            return undefined;
        }

        return cookies[name] ? decodeURIComponent(cookies[name]) : undefined;
    };

    const setCookie = (name, value, options = {}) => {
        if (!name || value === undefined) {
            console.warn("Both name and value are required to set a cookie");
            return;
        }

        const encodedValue = encodeURIComponent(value);
        let cookieString = `${name}=${encodedValue}`;

        if (options.maxAge) {
            const expires = new Date(Date.now() + options.maxAge * 1000);
            cookieString += `; expires=${expires.toUTCString()}`;
        }

        if (options.path) {
            cookieString += `; path=${options.path}`;
        }

        if (options.domain) {
            cookieString += `; domain=${options.domain}`;
        }

        if (
            options.secure ||
            (environment === "browser" && typeof window !== "undefined" && window.location.protocol === "https:")
        ) {
            cookieString += "; secure";
        }

        if (options.sameSite) {
            cookieString += `; samesite=${options.sameSite}`;
        }

        if (options.httpOnly) {
            cookieString += "; httponly";
        }

        if (environment === "browser" && typeof window !== "undefined") {
            document.cookie = cookieString;
        }

        setCookies((prevCookies) => ({
            ...prevCookies,
            [name]: encodedValue,
        }));
    };

    const deleteCookie = (name, options = {}) => {
        if (!name) {
            console.warn("Name is required to delete a cookie");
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
    };

    const getAllCookies = () => {
        return Object.entries(cookies).reduce((acc, [key, value]) => {
            acc[key] = decodeURIComponent(value);
            return acc;
        }, {});
    };

    const clearAllCookies = () => {
        Object.keys(cookies).forEach((name) => deleteCookie(name));
    };

    const hasCookie = (name) => {
        if (!name) {
            console.warn("Name is required to check if a cookie exists");
            return false;
        }

        return cookies.hasOwnProperty(name);
    };

    const updateCookie = (name, value, options = {}) => {
        if (!name || value === undefined) {
            console.warn("Both name and value are required to update a cookie");
            return;
        }

        setCookie(name, value, options);
    };

    const filterCookies = (predicate) => {
        if (typeof predicate !== "function") {
            console.warn("Predicate must be a function");
            return {};
        }

        return Object.entries(cookies).reduce((acc, [key, value]) => {
            if (predicate(key, decodeURIComponent(value))) {
                acc[key] = decodeURIComponent(value);
            }
            return acc;
        }, {});
    };

    const serializeCookies = () => {
        return JSON.stringify(getAllCookies());
    };

    const deserializeCookies = (serializedCookies) => {
        if (typeof serializedCookies !== "string") {
            console.warn("Serialized cookies must be a string");
            return;
        }

        try {
            const parsedCookies = JSON.parse(serializedCookies);
            Object.entries(parsedCookies).forEach(([key, value]) => {
                setCookie(key, value);
            });
        } catch (error) {
            console.error("Failed to deserialize cookies:", error);
        }
    };

    const cookieNames = Object.keys(cookies);
    const cookieValues = Object.values(cookies).map(decodeURIComponent);
    const cookieEntries = Object.entries(cookies).map(([key, value]) => [
        key,
        decodeURIComponent(value),
    ]);

    const cookieCount = cookieNames.length;

    const hasCookieValue = (value) => {
        if (value === undefined) {
            console.warn("Value is required to check if a cookie exists by value");
            return false;
        }

        return cookieValues.includes(value);
    };

    const getCookiesByPattern = (pattern) => {
        if (!(pattern instanceof RegExp)) {
            console.warn("Pattern must be a regular expression");
            return {};
        }

        return filterCookies((name) => pattern.test(name));
    };

    const setMultipleCookies = (cookieMap, options = {}) => {
        if (typeof cookieMap !== "object" || cookieMap === null) {
            console.warn("Cookie map must be an object");
            return;
        }

        Object.entries(cookieMap).forEach(([name, value]) => {
            setCookie(name, value, options);
        });
    };

    const deleteMultipleCookies = (names, options = {}) => {
        if (!Array.isArray(names)) {
            console.warn("Names must be an array");
            return;
        }

        names.forEach((name) => deleteCookie(name, options));
    };

    return (
        <CookieContext.Provider
            value={{
                cookies: getAllCookies(),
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
            }}
        >
            {children}
        </CookieContext.Provider>
    );
};

export const useCookies = () => {
    const context = useContext(CookieContext);
    if (!context) {
        throw new Error("useCookies must be used within a CookieProvider");
    }
    return context;
};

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

// Helper function to parse cookies
const parseCookies = (cookieString, initialCookies = {}) => {
    return cookieString.split("; ").reduce((acc, cookie) => {
        const [key, value] = cookie.split("=");
        acc[key] = decodeURIComponent(value);
        return acc;
    }, initialCookies);
};
