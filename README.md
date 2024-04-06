# React Device Inspector

`react-cookie-manager` is an easy-to-use React hook library for managing cookies in your web applications. It provides a
simple API for setting, getting, updating, and deleting cookies, along with advanced features like encryption, consent
management, fallback storage, and batch operations. It's designed to be robust, efficient, and compliant with privacy
regulations.

## Features

* **Simple API:**  Intuitive hooks (`useCookies` and `useCookie`) for managing cookies with minimal code.
* **Encryption:**  Automatically encrypts cookie values using CryptoJS (AES) for enhanced security. A unique key is
  generated and stored in `localStorage` for persistence.
* **Consent Management:** Built-in support for cookie consent categories (Essential, Functional, Analytics, Marketing),
  allowing you to comply with GDPR and other privacy regulations. Cookies are only set if consent has been given for
  their category.
* **Fallback Storage:**  Uses `localStorage` as a fallback when cookies are disabled or unavailable in the browser,
  ensuring data persistence. If `localStorage` is full or unavailable, it falls back to in-memory storage.
* **Batch Operations:**  Efficiently handle multiple cookie operations (setting, deleting) in a single batch, minimizing
  DOM updates and improving performance.
* **Cookie Options:**  Supports standard cookie options like `maxAge`, `expires`, `path`, `domain`, `secure`,
  `httpOnly`, and `sameSite`.
* **Comprehensive API:**  Provides a wide range of functions for advanced cookie management, including:
    * `getCookie(name)`: Get a cookie by name.
    * `setCookie(name, value, options)`: Set a cookie.
    * `deleteCookie(name, options)`: Delete a cookie.
    * `getAllCookies()`: Get all cookies.
    * `clearAllCookies()`: Clear all cookies.
    * `hasCookie(name)`: Check if a cookie exists.
    * `updateCookie(name, value, options)`: Update a cookie.
    * `filterCookies(predicate)`: Filter cookies based on a predicate function.
    * `serializeCookies()`: Serialize all cookies to a JSON string.
    * `deserializeCookies(serializedCookies)`: Deserialize cookies from a JSON string.
    * `cookieNames`: Get an array of all cookie names.
    * `cookieValues`: Get an array of all cookie values.
    * `cookieEntries`: Get an array of all cookie entries (name-value pairs).
    * `cookieCount`: Get the total number of cookies.
    * `hasCookieValue(value)`: Check if a specific cookie value exists.
    * `getCookiesByPattern(pattern)`: Get cookies matching a regular expression pattern.
    * `setMultipleCookies(cookieMap, options)`: Set multiple cookies at once.
    * `deleteMultipleCookies(names, options)`: Delete multiple cookies at once.
    * `setConsentForCategory(category, consent)`: Set consent for a cookie category.
    * `cookieConsent`: Get the current cookie consent status.
    * `getCookieSize(name)`: Get the size of a cookie in bytes.
    * `getTotalCookieSize()`: Get the total size of all cookies in bytes.
    * `getCookieSizeStatus()`: Get the status of cookie storage usage (percentage used, total bytes, and whether it's at
      risk of exceeding the limit).
    * `startBatch()`: Start a batch operation for setting/deleting multiple cookies.
    * `endBatch()`: End the batch operation and apply the changes.
    * `generateCSRFToken()`: Generate a CSRF token and store it in a cookie.
* **Storage Mechanism Detection:**  Automatically detects the available storage mechanism (`cookies`, `localStorage`, or
  `memory`) and uses the best available option.
* **Detailed Logging:** Provides informative warning and error messages to the console to help with debugging.
* **Comprehensive Testing:**  Includes a thorough test suite using `@testing-library/react` to ensure reliability.
* **TypeScript Support:**  Written with TypeScript, providing type safety and improved developer experience.
* **Demo application:** Includes a demo application that allows users to easily manage cookies, view cookie statistics,
  handle cookie consent, and view documentation.

## Technologies Used

* **React:**  JavaScript library for building user interfaces.
* **React Hooks:**  `useState`, `useEffect`, `useCallback`, `useMemo`, `useContext`, `createContext`.
* **CryptoJS:**  JavaScript library for encryption (AES).
* **@testing-library/react:**  Testing library for React components.
* **@testing-library/jest-dom:** Custom Jest matchers for asserting on DOM nodes.
* **Jest:**  JavaScript testing framework.
* **web-vitals:** Library for measuring web vitals.
* **Create React App:** Used for project setup.

## Usage

### Basic Usage

```javascript
import React from 'react';
import {CookieProvider, useCookies} from 'react-cookie-manager';

// Wrap your app with the CookieProvider
const App = () => (
    <CookieProvider>
        <YourComponent/>
    </CookieProvider>
);

// Use the hook in your components
const YourComponent = () => {
    const {setCookie, getCookie, deleteCookie} = useCookies();

    // Set a cookie
    const handleSetCookie = () => {
        setCookie('myCookie', 'myValue', {maxAge: 3600}); // Expires in 1 hour
    };

    // Get a cookie
    const handleGetCookie = () => {
        const value = getCookie('myCookie');
        console.log('Cookie value:', value); // Output: Cookie value: myValue (after setting)
    };

    // Delete a cookie
    const handleDeleteCookie = () => {
        deleteCookie('myCookie');
    };

    return (
        <div>
            <button onClick={handleSetCookie}>Set Cookie</button>
            <button onClick={handleGetCookie}>Get Cookie</button>
            <button onClick={handleDeleteCookie}>Delete Cookie</button>
        </div>
    );
};

export default App;

```

### Using `useCookie` Hook (Simplified Single Cookie Management)

```javascript
import React from 'react';
import {CookieProvider, useCookie} from 'react-cookie-manager';

const App = () => (
    <CookieProvider>
        <MyComponent/>
    </CookieProvider>
);

const MyComponent = () => {
    const [myCookieValue, setMyCookie, removeMyCookie] = useCookie('mySingleCookie');

    return (
        <div>
            <p>Cookie Value: {myCookieValue || 'Not Set'}</p>
            <button onClick={() => setMyCookie('newValue')}>Set Cookie</button>
            <button onClick={removeMyCookie}>Remove Cookie</button>
        </div>
    );
};

export default App;

```

### Cookie Consent

```javascript
import {CookieProvider, useCookies, COOKIE_CATEGORIES} from 'react-cookie-manager';

const App = () => (
    <CookieProvider>
        <ConsentComponent/>
    </CookieProvider>
);

const ConsentComponent = () => {
    const {setCookie, getCookie, setConsentForCategory, cookieConsent} = useCookies();

    const handleSetAnalyticsCookie = () => {
        setCookie('analytics_cookie', 'someAnalyticsData', {
            category: COOKIE_CATEGORIES.ANALYTICS,
        });
    };

    const handleGetAnalyticsCookie = () => {
        const value = getCookie('analytics_cookie');
        console.log('Analytics cookie value:', value);
    }

    const handleGiveAnalyticsConsent = () => {
        setConsentForCategory(COOKIE_CATEGORIES.ANALYTICS, true);
    };

    return (
        <div>
            <button onClick={handleGiveAnalyticsConsent}>Give Analytics Consent</button>
            <button onClick={handleSetAnalyticsCookie} disabled={!cookieConsent.analytics}>
                Set Analytics Cookie
            </button>
            <button onClick={handleGetAnalyticsCookie}>
                Get Analytics Cookie
            </button>

            <p>Analytics Consent: {cookieConsent.analytics ? 'Given' : 'Not Given'}</p>
        </div>
    );
};

export default App;

```

### Batch Operations

```javascript
import {CookieProvider, useCookies} from 'react-cookie-manager';

const App = () => (
    <CookieProvider>
        <BatchExample/>
    </CookieProvider>
);

const BatchExample = () => {
    const {startBatch, endBatch, setCookie, getCookie} = useCookies();

    const handleBatchSet = () => {
        startBatch();
        setCookie('cookie1', 'value1');
        setCookie('cookie2', 'value2');
        setCookie('cookie3', 'value3');
        endBatch();
    };

    const handleGetCookies = () => {
        console.log("cookie1", getCookie('cookie1'));
        console.log("cookie2", getCookie('cookie2'));
        console.log("cookie3", getCookie('cookie3'));
    }

    return (
        <div>
            <button onClick={handleBatchSet}>Set Multiple Cookies (Batched)</button>
            <button onClick={handleGetCookies}>Get Cookies</button>
        </div>
    );
};
export default App;
```

### Advanced Cookie Options

```javascript
// ... within a component using useCookies()
const handleSetAdvancedCookie = () => {
    setCookie('advancedCookie', 'someValue', {
        maxAge: 60 * 60 * 24, // 1 day
        path: '/',
        domain: 'example.com',
        secure: true,
        httpOnly: true,
        sameSite: 'strict',
        category: COOKIE_CATEGORIES.FUNCTIONAL,
    });
};

```

### CookieProvider Props

* `children` (React.ReactNode):  The child components that will have access to the cookie context.  (Required)
* `cookies` (Object.<string, string>):  Initial cookies to populate the state. Useful for server-side rendering. (
  Optional, defaults to `{}`)
* `environment` ('browser' | 'server'):  Specifies the environment. Set to 'server' for server-side rendering. (
  Optional, defaults to 'browser')
* `useLocalStorageFallback` (boolean):  Enables/disables the `localStorage` fallback. (Optional, defaults to `true`)
* `initTimeout` (number): Timeout in milliseconds for initialization before using fallback. (Optional, defaults to
  `2000`)

### `COOKIE_CATEGORIES`

An object containing the predefined cookie categories:

```javascript
export const COOKIE_CATEGORIES = {
    ESSENTIAL: 'essential',
    FUNCTIONAL: 'functional',
    ANALYTICS: 'analytics',
    MARKETING: 'marketing'
};
```

### Error Handling

The hook provides detailed error and warning messages to the console to help with debugging. For example:

* Warnings are logged if you try to set a cookie without a name or value, or if you try to set a cookie for a category
  without consent.
* Errors are logged if encryption or decryption fails, or if there are issues interacting with `localStorage`.
* Information is logged about the initialization status and the chosen storage mechanism.

The `setCookie`, `deleteCookie`, `updateCookie`, `setMultipleCookies`, `deleteMultipleCookies`, `deserializeCookies`,
and `setConsentForCategory` methods all return a boolean indicating success or failure. This allows you to handle errors
in your application logic.

### Demo Application

The provided `src/App.js` file implements a demo application that showcases the features of `react-cookie-manager`. It
includes:

* **Dashboard:** Displays the total number of cookies, storage used, and a progress bar indicating how close you are to
  the browser's cookie storage limit.
* **Cookie Form:**  Allows you to create new cookies with various options (name, value, category, maxAge, domain, path,
  secure, httpOnly, sameSite). Includes an "Advanced Settings" toggle to show/hide the less common options. Displays
  success/error notifications.
* **Cookie List:**  Displays a list of all current cookies, with options to edit and delete each cookie. Includes a
  search bar to filter cookies by name or value. Provides a "Clear All" button with a confirmation step.
* **Consent Settings** Allows managing cookie consent.
* **Documentation** Provides documentation on how to use the React Cookie Manager.

## License

Copyright (c) 2025 - Alexander Schneider. All rights reserved. This software is closed-source and not available for
distribution or modification without express written permission.