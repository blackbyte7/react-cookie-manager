import React, {useState} from "react";
import {CookieProvider, useCookies} from "./hooks/CookieManagerHook";

const App = () => {
    return (
        <CookieProvider>
            <div className="app">
                <header className="app-header">
                    <h1>Cookie Manager Example</h1>
                </header>
                <main className="app-main">
                    <CookieForm/>
                    <CookieList/>
                </main>
                <footer className="app-footer">
                    <p>&copy; 2023 Cookie Manager. All rights reserved.</p>
                </footer>
            </div>
        </CookieProvider>
    );
};

const CookieForm = () => {
    const [name, setName] = useState("");
    const [value, setValue] = useState("");
    const [maxAge, setMaxAge] = useState("");
    const [domain, setDomain] = useState("");
    const [path, setPath] = useState("");
    const [secure, setSecure] = useState(false);
    const [httpOnly, setHttpOnly] = useState(false);
    const [sameSite, setSameSite] = useState("strict");
    const {setCookie} = useCookies();

    const handleSubmit = (e) => {
        e.preventDefault();
        const options = {
            maxAge: parseInt(maxAge),
            domain,
            path,
            secure,
            httpOnly,
            sameSite,
        };
        setCookie(name, value, options);
        setName("");
        setValue("");
        setMaxAge("");
        setDomain("");
        setPath("");
        setSecure(false);
        setHttpOnly(false);
        setSameSite("strict");
    };

    return (
        <section className="cookie-form">
            <h2>Set Cookie</h2>
            <form onSubmit={handleSubmit}>
                <div className="form-group">
                    <label htmlFor="name">Name:</label>
                    <input
                        type="text"
                        id="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                    />
                </div>
                <div className="form-group">
                    <label htmlFor="value">Value:</label>
                    <input
                        type="text"
                        id="value"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        required
                    />
                </div>
                <div className="form-group">
                    <label htmlFor="maxAge">Max Age (seconds):</label>
                    <input
                        type="number"
                        id="maxAge"
                        value={maxAge}
                        onChange={(e) => setMaxAge(e.target.value)}
                    />
                </div>
                <div className="form-group">
                    <label htmlFor="domain">Domain:</label>
                    <input
                        type="text"
                        id="domain"
                        value={domain}
                        onChange={(e) => setDomain(e.target.value)}
                    />
                </div>
                <div className="form-group">
                    <label htmlFor="path">Path:</label>
                    <input
                        type="text"
                        id="path"
                        value={path}
                        onChange={(e) => setPath(e.target.value)}
                    />
                </div>
                <div className="form-group">
                    <label htmlFor="secure">Secure:</label>
                    <input
                        type="checkbox"
                        id="secure"
                        checked={secure}
                        onChange={(e) => setSecure(e.target.checked)}
                    />
                </div>
                <div className="form-group">
                    <label htmlFor="httpOnly">HTTP Only:</label>
                    <input
                        type="checkbox"
                        id="httpOnly"
                        checked={httpOnly}
                        onChange={(e) => setHttpOnly(e.target.checked)}
                    />
                </div>
                <div className="form-group">
                    <label htmlFor="sameSite">Same Site:</label>
                    <select
                        id="sameSite"
                        value={sameSite}
                        onChange={(e) => setSameSite(e.target.value)}
                    >
                        <option value="strict">Strict</option>
                        <option value="lax">Lax</option>
                        <option value="none">None</option>
                    </select>
                </div>
                <button type="submit">Set Cookie</button>
            </form>
        </section>
    );
};

const CookieList = () => {
    const {cookies, deleteCookie, clearAllCookies} = useCookies();

    return (
        <section className="cookie-list">
            <h2>Cookie List</h2>
            {Object.entries(cookies).length === 0 ? (
                <p>No cookies found.</p>
            ) : (
                <ul>
                    {Object.entries(cookies).map(([name, value]) => (
                        <li key={name}>
              <span>
                {name}: {value}
              </span>
                            <button onClick={() => deleteCookie(name)}>Delete</button>
                        </li>
                    ))}
                </ul>
            )}
            <button onClick={clearAllCookies}>Clear All Cookies</button>
        </section>
    );
};

export default App;
