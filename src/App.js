import React, {useEffect, useState} from "react";
import {COOKIE_CATEGORIES, CookieProvider, useCookies} from "./hooks/CookieManagerHook";
import "./App.css";

const App = () => {
    const [activeTab, setActiveTab] = useState("dashboard");

    return (
        <CookieProvider>
            <div className="app-container">
                <Sidebar activeTab={activeTab} setActiveTab={setActiveTab}/>
                <div className="content-area">
                    <Header/>
                    <main className="main-content">
                        {activeTab === "dashboard" && <Dashboard/>}
                        {activeTab === "consent-management" && <ConsentManager/>}
                        {activeTab === "documentation" && <Documentation/>}
                    </main>
                    <Footer/>
                </div>
            </div>
        </CookieProvider>
    );
};

const Header = () => {
    const [isDarkMode, setIsDarkMode] = useState(false);

    useEffect(() => {
        if (isDarkMode) {
            document.body.classList.add("dark-mode");
        } else {
            document.body.classList.remove("dark-mode");
        }
    }, [isDarkMode]);

    return (
        <header className="app-header">
            <h1>React Cookie Manager</h1>
            <div className="header-actions">
                <button
                    className="theme-toggle"
                    onClick={() => setIsDarkMode(!isDarkMode)}
                    aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
                >
                    {isDarkMode ? "🌞" : "🌙"}
                </button>
            </div>
        </header>
    );
};

const Sidebar = ({activeTab, setActiveTab}) => {
    return (
        <aside className="sidebar">
            <div className="sidebar-header">
                <div className="logo">
                    <span className="logo-icon">🍪</span>
                    <h2>Cookie Manager</h2>
                </div>
            </div>
            <nav className="sidebar-nav">
                <ul>
                    <li className={activeTab === "dashboard" ? "active" : ""}>
                        <button
                            className="nav-link"
                            onClick={() => setActiveTab("dashboard")}
                        >
                            Dashboard
                        </button>
                    </li>
                    <li className={activeTab === "consent-management" ? "active" : ""}>
                        <button
                            className="nav-link"
                            onClick={() => setActiveTab("consent-management")}
                        >
                            Consent Settings
                        </button>
                    </li>
                    <li className={activeTab === "documentation" ? "active" : ""}>
                        <button
                            className="nav-link"
                            onClick={() => setActiveTab("documentation")}
                        >
                            Documentation
                        </button>
                    </li>
                </ul>
            </nav>
            <div className="sidebar-footer">
                <p>Version 1.0.0</p>
            </div>
        </aside>
    );
};

const Dashboard = () => {
    const {cookieCount, getTotalCookieSize, getCookieSizeStatus} = useCookies();
    const [sizeStatus, setSizeStatus] = useState({
        atRisk: false,
        percentUsed: 0,
        totalBytes: 0
    });

    useEffect(() => {
        setSizeStatus(getCookieSizeStatus());
    }, [cookieCount, getTotalCookieSize, getCookieSizeStatus]);

    return (
        <div className="dashboard-container">
            <div className="dashboard-header">
                <h2>Cookie Dashboard</h2>
                <p>Manage and monitor your cookies in one place</p>
            </div>

            <div className="stats-container">
                <div className="stat-card">
                    <h3>Total Cookies</h3>
                    <div className="stat-value">{cookieCount}</div>
                </div>
                <div className="stat-card">
                    <h3>Storage Used</h3>
                    <div className="stat-value">{Math.round(sizeStatus.percentUsed)}%</div>
                    <div className="progress-bar">
                        <div
                            className="progress-fill"
                            style={{
                                width: `${sizeStatus.percentUsed}%`,
                                backgroundColor: sizeStatus.atRisk ? "#ef4444" : "#10b981"
                            }}
                        ></div>
                    </div>
                    <div className="stat-description">
                        {sizeStatus.totalBytes} bytes of 4MB limit
                    </div>
                </div>
            </div>

            <div className="dashboard-grid">
                <div className="grid-card">
                    <CookieForm/>
                </div>
                <div className="grid-card">
                    <CookieList/>
                </div>
            </div>
        </div>
    );
};

const ConsentManager = () => {
    const {cookieConsent, setConsentForCategory, COOKIE_CATEGORIES} = useCookies();
    const [consentUpdated, setConsentUpdated] = useState(false);

    const handleConsentChange = (category, value) => {
        setConsentForCategory(category, value);
        setConsentUpdated(true);
        setTimeout(() => {
            setConsentUpdated(false);
        }, 3000);
    };

    return (
        <div className="dashboard-container">
            <div className="dashboard-header">
                <h2>Cookie Consent Management</h2>
                <p>Control which types of cookies are allowed on your website</p>
            </div>

            {consentUpdated && (
                <div className="notification success">
                    Consent settings updated successfully!
                    <button
                        className="notification-close"
                        onClick={() => setConsentUpdated(false)}
                    >
                        ×
                    </button>
                </div>
            )}

            <div className="grid-card">
                <div className="consent-manager">
                    <div className="consent-description">
                        <p>
                            Cookie consent is required for certain types of cookies. Essential
                            cookies are always enabled as they are necessary for the website to
                            function properly.
                        </p>
                    </div>

                    <div className="consent-options">
                        <div className="consent-option">
                            <div className="consent-info">
                                <h3>Essential Cookies</h3>
                                <p>
                                    Necessary for the website to function properly. These cannot be
                                    disabled.
                                </p>
                            </div>
                            <div className="consent-toggle">
                                <input
                                    type="checkbox"
                                    id="essential-consent"
                                    checked={true}
                                    disabled
                                />
                                <label htmlFor="essential-consent">Always Enabled</label>
                            </div>
                        </div>

                        <div className="consent-option">
                            <div className="consent-info">
                                <h3>Functional Cookies</h3>
                                <p>Enable personalized features and save preferences.</p>
                            </div>
                            <div className="consent-toggle">
                                <input
                                    type="checkbox"
                                    id="functional-consent"
                                    checked={cookieConsent[COOKIE_CATEGORIES.FUNCTIONAL]}
                                    onChange={(e) =>
                                        handleConsentChange(
                                            COOKIE_CATEGORIES.FUNCTIONAL,
                                            e.target.checked
                                        )
                                    }
                                />
                                <label htmlFor="functional-consent">
                                    {cookieConsent[COOKIE_CATEGORIES.FUNCTIONAL]
                                        ? "Enabled"
                                        : "Disabled"}
                                </label>
                            </div>
                        </div>

                        <div className="consent-option">
                            <div className="consent-info">
                                <h3>Analytics Cookies</h3>
                                <p>Help understand how visitors interact with the website.</p>
                            </div>
                            <div className="consent-toggle">
                                <input
                                    type="checkbox"
                                    id="analytics-consent"
                                    checked={cookieConsent[COOKIE_CATEGORIES.ANALYTICS]}
                                    onChange={(e) =>
                                        handleConsentChange(
                                            COOKIE_CATEGORIES.ANALYTICS,
                                            e.target.checked
                                        )
                                    }
                                />
                                <label htmlFor="analytics-consent">
                                    {cookieConsent[COOKIE_CATEGORIES.ANALYTICS]
                                        ? "Enabled"
                                        : "Disabled"}
                                </label>
                            </div>
                        </div>

                        <div className="consent-option">
                            <div className="consent-info">
                                <h3>Marketing Cookies</h3>
                                <p>
                                    Used to track visitors across websites for advertising
                                    purposes.
                                </p>
                            </div>
                            <div className="consent-toggle">
                                <input
                                    type="checkbox"
                                    id="marketing-consent"
                                    checked={cookieConsent[COOKIE_CATEGORIES.MARKETING]}
                                    onChange={(e) =>
                                        handleConsentChange(
                                            COOKIE_CATEGORIES.MARKETING,
                                            e.target.checked
                                        )
                                    }
                                />
                                <label htmlFor="marketing-consent">
                                    {cookieConsent[COOKIE_CATEGORIES.MARKETING]
                                        ? "Enabled"
                                        : "Disabled"}
                                </label>
                            </div>
                        </div>
                    </div>

                    <div className="consent-info-box">
                        <h4>Note about cookie consent</h4>
                        <p>
                            When consent for a cookie category is revoked, all cookies in that
                            category will be automatically deleted. New cookies in that category
                            cannot be created until consent is given.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};

const Documentation = () => {
    return (
        <div className="dashboard-container">
            <div className="dashboard-header">
                <h2>Documentation</h2>
                <p>Learn how to use the React Cookie Manager</p>
            </div>

            <div className="grid-card">
                <div className="documentation">
                    <div className="doc-section">
                        <h3>Getting Started</h3>
                        <p>
                            React Cookie Manager is a comprehensive solution for managing cookies
                            in React applications. It provides hooks and components to easily
                            handle cookie operations while respecting user consent and privacy
                            regulations.
                        </p>

                        <h4>Installation</h4>
                        <div className="code-block">
                            <code>npm install react-cookie-manager</code>
                        </div>

                        <h4>Basic Usage</h4>
                        <div className="code-block">
                            <pre>
                                {`import { CookieProvider, useCookies } from 'react-cookie-manager';

// Wrap your app with the provider
const App = () => (
  <CookieProvider>
    <YourComponent />
  </CookieProvider>
);

// Use the hook in your components
const YourComponent = () => {
  const { setCookie, getCookie, deleteCookie } = useCookies();
  
  // Set a cookie
  setCookie('name', 'value');
  
  // Get a cookie
  const value = getCookie('name');
  
  // Delete a cookie
  deleteCookie('name');
  
  return <div>Your component content</div>;
};`}
                            </pre>
                        </div>
                    </div>

                    <div className="doc-section">
                        <h3>Main Features</h3>
                        <ul className="feature-list">
                            <li>
                                <strong>Simple API</strong>: Easy-to-use hooks for managing cookies
                            </li>
                            <li>
                                <strong>Consent Management</strong>: Built-in support for cookie
                                consent categories
                            </li>
                            <li>
                                <strong>Encryption</strong>: Automatic encryption of cookie values
                            </li>
                            <li>
                                <strong>Fallback Storage</strong>: Uses localStorage as fallback
                                when cookies are disabled
                            </li>
                            <li>
                                <strong>Batch Operations</strong>: Efficiently handle multiple
                                cookie operations
                            </li>
                        </ul>
                    </div>

                    <div className="doc-section">
                        <h3>API Reference</h3>
                        <h4>Hooks</h4>
                        <p>
                            <code>useCookies()</code> - Main hook providing all cookie management
                            functions
                        </p>
                        <p>
                            <code>useCookie(name)</code> - Simplified hook for managing a single
                            cookie
                        </p>

                        <h4>Components</h4>
                        <p>
                            <code>CookieProvider</code> - Provider component that enables cookie
                            functionality
                        </p>

                        <h4>Constants</h4>
                        <p>
                            <code>COOKIE_CATEGORIES</code> - Enum of available cookie categories
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};

const CookieForm = () => {
    const [name, setName] = useState("");
    const [value, setValue] = useState("");
    const [maxAge, setMaxAge] = useState("");
    const [domain, setDomain] = useState("");
    const [path, setPath] = useState("/");
    const [secure, setSecure] = useState(false);
    const [httpOnly, setHttpOnly] = useState(false);
    const [sameSite, setSameSite] = useState("strict");
    const [category, setCategory] = useState(COOKIE_CATEGORIES.ESSENTIAL);
    const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
    const [notification, setNotification] = useState({
        show: false,
        type: "",
        message: ""
    });

    const {setCookie, cookieConsent} = useCookies();

    const handleSubmit = (e) => {
        e.preventDefault();

        const options = {
            maxAge: maxAge ? parseInt(maxAge, 10) : undefined,
            domain: domain || undefined,
            path,
            secure,
            httpOnly,
            sameSite,
            category
        };

        const success = setCookie(name, value, options);

        if (success) {
            setNotification({
                show: true,
                type: "success",
                message: `Cookie "${name}" was successfully created!`
            });

            // Reset form
            setName("");
            setValue("");
            setMaxAge("");
            setDomain("");
            setPath("/");
            setSecure(false);
            setHttpOnly(false);
            setSameSite("strict");
            setCategory(COOKIE_CATEGORIES.ESSENTIAL);

            setTimeout(() => {
                setNotification({show: false, type: "", message: ""});
            }, 3000);
        } else {
            let errorMessage = "Failed to create cookie. Please check your inputs.";

            if (category !== COOKIE_CATEGORIES.ESSENTIAL && !cookieConsent[category]) {
                errorMessage = `Cannot create ${category} cookie: Consent not given. Enable it in Consent Settings.`;
            }

            setNotification({
                show: true,
                type: "error",
                message: errorMessage
            });

            setTimeout(() => {
                setNotification({show: false, type: "", message: ""});
            }, 5000);
        }
    };

    return (
        <section className="cookie-form-container">
            <h3>Create New Cookie</h3>

            {notification.show && (
                <div className={`notification ${notification.type}`}>
                    {notification.message}
                    <button
                        className="notification-close"
                        onClick={() => setNotification({show: false, type: "", message: ""})}
                    >
                        ×
                    </button>
                </div>
            )}

            <form onSubmit={handleSubmit}>
                <div className="form-group">
                    <label htmlFor="name">Cookie Name</label>
                    <input
                        type="text"
                        id="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Enter cookie name"
                        required
                        className="form-control"
                    />
                </div>

                <div className="form-group">
                    <label htmlFor="value">Cookie Value</label>
                    <input
                        type="text"
                        id="value"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        placeholder="Enter cookie value"
                        required
                        className="form-control"
                    />
                </div>

                <div className="form-group">
                    <label htmlFor="category">Category</label>
                    <select
                        id="category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="form-control"
                    >
                        <option value={COOKIE_CATEGORIES.ESSENTIAL}>Essential</option>
                        <option value={COOKIE_CATEGORIES.FUNCTIONAL}>
                            Functional{" "}
                            {!cookieConsent[COOKIE_CATEGORIES.FUNCTIONAL] && "(Requires Consent)"}
                        </option>
                        <option value={COOKIE_CATEGORIES.ANALYTICS}>
                            Analytics{" "}
                            {!cookieConsent[COOKIE_CATEGORIES.ANALYTICS] && "(Requires Consent)"}
                        </option>
                        <option value={COOKIE_CATEGORIES.MARKETING}>
                            Marketing{" "}
                            {!cookieConsent[COOKIE_CATEGORIES.MARKETING] && "(Requires Consent)"}
                        </option>
                    </select>
                    {category !== COOKIE_CATEGORIES.ESSENTIAL && !cookieConsent[category] && (
                        <small className="consent-warning">
                            Consent for this category is not enabled. Go to Consent Settings to
                            enable.
                        </small>
                    )}
                </div>

                <div className="advanced-settings">
                    <button
                        type="button"
                        className="advanced-toggle"
                        onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
                    >
                        {isAdvancedOpen ? "Hide Advanced Settings" : "Show Advanced Settings"}
                    </button>

                    {isAdvancedOpen && (
                        <div className="advanced-form">
                            <div className="form-group">
                                <label htmlFor="maxAge">Max Age (seconds)</label>
                                <input
                                    type="number"
                                    id="maxAge"
                                    value={maxAge}
                                    onChange={(e) => setMaxAge(e.target.value)}
                                    placeholder="Cookie lifetime in seconds"
                                    className="form-control"
                                />
                                <small>Leave empty for session cookie</small>
                            </div>

                            <div className="form-group">
                                <label htmlFor="domain">Domain</label>
                                <input
                                    type="text"
                                    id="domain"
                                    value={domain}
                                    onChange={(e) => setDomain(e.target.value)}
                                    placeholder="e.g., example.com"
                                    className="form-control"
                                />
                                <small>Leave empty for current domain</small>
                            </div>

                            <div className="form-group">
                                <label htmlFor="path">Path</label>
                                <input
                                    type="text"
                                    id="path"
                                    value={path}
                                    onChange={(e) => setPath(e.target.value)}
                                    placeholder="e.g., /"
                                    className="form-control"
                                />
                            </div>

                            <div className="form-row">
                                <div className="form-check">
                                    <input
                                        type="checkbox"
                                        id="secure"
                                        checked={secure}
                                        onChange={(e) => setSecure(e.target.checked)}
                                        className="form-check-input"
                                    />
                                    <label htmlFor="secure" className="form-check-label">
                                        Secure
                                    </label>
                                    <small>HTTPS only</small>
                                </div>

                                <div className="form-check">
                                    <input
                                        type="checkbox"
                                        id="httpOnly"
                                        checked={httpOnly}
                                        onChange={(e) => setHttpOnly(e.target.checked)}
                                        className="form-check-input"
                                    />
                                    <label htmlFor="httpOnly" className="form-check-label">
                                        HTTP Only
                                    </label>
                                    <small>Not accessible via JavaScript</small>
                                </div>
                            </div>

                            <div className="form-group">
                                <label htmlFor="sameSite">Same Site</label>
                                <select
                                    id="sameSite"
                                    value={sameSite}
                                    onChange={(e) => setSameSite(e.target.value)}
                                    className="form-control"
                                >
                                    <option value="strict">Strict</option>
                                    <option value="lax">Lax</option>
                                    <option value="none">None</option>
                                </select>
                            </div>
                        </div>
                    )}
                </div>

                <button type="submit" className="btn btn-primary">
                    Create Cookie
                </button>
            </form>
        </section>
    );
};

const CookieList = () => {
    const {cookies, deleteCookie, clearAllCookies, getCookie, updateCookie} = useCookies();
    const [isConfirmingClear, setIsConfirmingClear] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const [filteredCookies, setFilteredCookies] = useState({});

    const [editingCookie, setEditingCookie] = useState(null);
    const [editValue, setEditValue] = useState("");
    const [editNotification, setEditNotification] = useState({show: false, message: ""});

    useEffect(() => {
        if (searchTerm) {
            const filtered = Object.entries(cookies).reduce((acc, [name, value]) => {
                if (
                    name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    String(value).toLowerCase().includes(searchTerm.toLowerCase())
                ) {
                    acc[name] = value;
                }
                return acc;
            }, {});
            setFilteredCookies(filtered);
        } else {
            setFilteredCookies(cookies);
        }
    }, [cookies, searchTerm]);

    const handleClearAll = () => {
        clearAllCookies();
        setIsConfirmingClear(false);
    };

    const handleEditClick = (name) => {
        const value = getCookie(name);
        setEditValue(value || "");
        setEditingCookie(name);
    };

    const handleSaveEdit = () => {
        const success = updateCookie(editingCookie, editValue);

        if (success) {
            setEditNotification({
                show: true,
                message: `Cookie "${editingCookie}" was successfully updated!`
            });

            setTimeout(() => {
                setEditNotification({show: false, message: ""});
            }, 3000);

            setEditingCookie(null);
        } else {
            setEditNotification({
                show: true,
                message: "Failed to update cookie. Please try again."
            });

            setTimeout(() => {
                setEditNotification({show: false, message: ""});
            }, 3000);
        }
    };

    return (
        <section className="cookie-list-container">
            <div className="list-header">
                <h3>Current Cookies</h3>
                <div className="list-actions">
                    <div className="search-container">
                        <input
                            type="text"
                            placeholder="Search cookies..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="search-input"
                        />
                        {searchTerm && (
                            <button
                                className="search-clear"
                                onClick={() => setSearchTerm("")}
                                aria-label="Clear search"
                            >
                                ×
                            </button>
                        )}
                    </div>

                    {isConfirmingClear ? (
                        <div className="confirm-actions">
                            <span>Are you sure?</span>
                            <button
                                className="btn btn-danger btn-sm"
                                onClick={handleClearAll}
                            >
                                Yes, Clear All
                            </button>
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => setIsConfirmingClear(false)}
                            >
                                Cancel
                            </button>
                        </div>
                    ) : (
                        <button
                            className="btn btn-danger btn-sm"
                            onClick={() => setIsConfirmingClear(true)}
                            disabled={Object.keys(cookies).length === 0}
                        >
                            Clear All
                        </button>
                    )}
                </div>
            </div>

            {editNotification.show && (
                <div className="notification success">
                    {editNotification.message}
                    <button
                        className="notification-close"
                        onClick={() => setEditNotification({show: false, message: ""})}
                    >
                        ×
                    </button>
                </div>
            )}

            <div className="cookie-list">
                {Object.keys(filteredCookies).length === 0 ? (
                    <div className="empty-state">
                        <p>No cookies found.</p>
                        {searchTerm && <p>Try a different search term or clear the search.</p>}
                        {!searchTerm && <p>Create a new cookie to get started.</p>}
                    </div>
                ) : (
                    <ul className="cookie-items">
                        {Object.entries(filteredCookies).map(([name, value]) => (
                            <li key={name} className="cookie-item">
                                <div className="cookie-info">
                                    <span className="cookie-name">{name}</span>
                                    <span className="cookie-value">{value}</span>
                                </div>
                                <div className="cookie-actions">
                                    <button
                                        className="btn btn-primary btn-sm"
                                        onClick={() => handleEditClick(name)}
                                        aria-label={`Edit cookie ${name}`}
                                    >
                                        Edit
                                    </button>
                                    <button
                                        className="btn btn-danger btn-sm"
                                        onClick={() => deleteCookie(name)}
                                        aria-label={`Delete cookie ${name}`}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {editingCookie && (
                <div className="cookie-edit-modal-overlay">
                    <div className="cookie-edit-modal">
                        <div className="modal-header">
                            <h3>Edit Cookie</h3>
                            <button
                                className="modal-close"
                                onClick={() => setEditingCookie(null)}
                                aria-label="Close modal"
                            >
                                ×
                            </button>
                        </div>
                        <div className="modal-body">
                            <div className="form-group">
                                <label htmlFor="cookie-name">Cookie Name</label>
                                <input
                                    type="text"
                                    id="cookie-name"
                                    value={editingCookie}
                                    disabled
                                    className="form-control"
                                />
                                <small>Cookie names cannot be changed</small>
                            </div>
                            <div className="form-group">
                                <label htmlFor="cookie-value">Cookie Value</label>
                                <input
                                    type="text"
                                    id="cookie-value"
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    className="form-control"
                                    placeholder="Enter new cookie value"
                                />
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button
                                className="btn btn-secondary"
                                onClick={() => setEditingCookie(null)}
                            >
                                Cancel
                            </button>
                            <button
                                className="btn btn-primary"
                                onClick={handleSaveEdit}
                                disabled={!editValue}
                            >
                                Save Changes
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
};

const Footer = () => {
    return (
        <footer className="app-footer">
            <div className="footer-content">
                <p>&copy; 2025 React Cookie Manager. All rights reserved.</p>
                <div className="footer-links">
                    <a
                        href="https://github.com/yourusername/react-cookie-manager"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        GitHub
                    </a>
                    <a
                        href="https://www.npmjs.com/package/react-cookie-manager"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        NPM
                    </a>
                </div>
            </div>
        </footer>
    );
};

export default App;