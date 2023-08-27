import React, { createContext, useContext, useState, useEffect } from "react";
const CookieContext = createContext();

export const CookieProvider = ({ children }) => {
    const [cookies, setCookies] = useState(() => {
        if (typeof window !== "undefined") {
            return document.cookie.split("; ").reduce((acc, cookie) => {
                const [key, value] = cookie.split("=");
                acc[key] = value;
                return acc;
            }, {});
        } else {
            return {};
        }
    });

    // Update cookies state when document.cookie changes
    useEffect(() => {
        const updateCookies = () => {
            setCookies(document.cookie.split("; ").reduce((acc, cookie) => {
                    const [key, value] = cookie.split("=");
                    acc[key] = value;
                    return acc;
                }, {})
            );
        };
        const handleStorageEvent = (event) => {
            if (event.key === "cookie_change") {
                updateCookies();
            }
        };
        window.addEventListener("storage", updateCookies);
        return () => {
            window.removeEventListener("storage", updateCookies);
        };
    }, []);

    const getCookie = (name) => {
        return cookies[name];
    };

    const setCookie = (name, value, options = {}) => {
        if (!name || !value) {
            throw new Error("Both name and value are required to set a cookie");
        }
        let cookieString = `${name}=${value}`;
        if (options.expires) {
            cookieString += `; expires=${options.expires}`;
        }
        if (options.path) {
            cookieString += `; path=${options.path}`;
        }
        if (options.domain) {
            cookieString += `; domain=${options.domain}`;
        }
        if (options.secure) {
            cookieString += "; secure";
        }
        document.cookie = cookieString;
    };

    const deleteCookie = (name) => {
        if (!name) {
            throw new Error("Name is required to delete a cookie");
        }
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/`;
    };
    return (
        <CookieContext.Provider value={{ cookies, getCookie, setCookie, deleteCookie }}>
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
    const removeValue = () => {
        deleteCookie(name);
    };
    return [value, setValue, removeValue];
};