import React, { createContext, useContext, useState, useEffect } from "react";

const CookieContext = createContext();

export const CookieProvider = ({ children }) => {
    const [cookies, setCookies] = useState(() => {
        if (typeof window !== "undefined") {
            return document.cookie.split("; ").reduce((acc, cookie) => {
                const [key, value] = cookie.split("=");
                acc[key] = decodeURIComponent(value);
                return acc;
            }, {});
        } else {
            return {};
        }
    });

    useEffect(() => {
        const updateCookies = () => {
            setCookies(
                document.cookie.split("; ").reduce((acc, cookie) => {
                    const [key, value] = cookie.split("=");
                    acc[key] = decodeURIComponent(value);
                    return acc;
                }, {})
            );
        };

        const handleStorageEvent = (event) => {
            if (event.key === "cookie_change") {
                updateCookies();
            }
        };

        window.addEventListener("storage", handleStorageEvent);

        return () => {
            window.removeEventListener("storage", handleStorageEvent);
        };
    }, []);

    const getCookie = (name) => {
        return cookies[name];
    };

    const setCookie = (name, value, options = {}) => {
        if (!name || !value) {
            throw new Error("Both name and value are required to set a cookie");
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

        if (options.secure || (typeof window !== "undefined" && window.location.protocol === "https:")) {
            cookieString += "; secure";
        }

        if (options.sameSite) {
            cookieString += `; samesite=${options.sameSite}`;
        }

        document.cookie = cookieString;
    };

    const deleteCookie = (name, options = {}) => {
        if (!name) {
            throw new Error("Name is required to delete a cookie");
        }

        const deleteOptions = {
            ...options,
            expires: "Thu, 01 Jan 1970 00:00:00 UTC",
        };

        setCookie(name, "", deleteOptions);
    };

    const getAllCookies = () => {
        return cookies;
    };

    const clearAllCookies = () => {
        Object.keys(cookies).forEach((name) => deleteCookie(name));
    };

    const hasCookie = (name) => {
        return cookies.hasOwnProperty(name);
    };

    return (
        <CookieContext.Provider
            value={{
                cookies,
                getCookie,
                setCookie,
                deleteCookie,
                getAllCookies,
                clearAllCookies,
                hasCookie,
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
    const { cookies, getCookie, setCookie, deleteCookie } = useCookies();
    const value = getCookie(name);

    const setValue = (newValue, options) => {
        setCookie(name, newValue, options);
    };

    const removeValue = (options) => {
        deleteCookie(name, options);
    };

    return [value, setValue, removeValue];
};