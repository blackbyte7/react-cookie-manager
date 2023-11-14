import React from "react";
import {CookieProvider, useCookie} from "./hooks/CookieManagerHook";

const App = () => {
    return (
        <CookieProvider>
            <div>
                <h1>Cookie Manager Example</h1>
                <CookieForm/>
                <CookieList/>
            </div>
        </CookieProvider>
    );
};

const CookieForm = () => {
    const [name, setName] = React.useState("");
    const [value, setValue] = React.useState("");
    const [maxAge, setMaxAge] = React.useState("");
    const {setCookie} = useCookie(name);

    const handleSubmit = (e) => {
        e.preventDefault();
        setCookie(value, {maxAge: parseInt(maxAge)});
        setName("");
        setValue("");
        setMaxAge("");
    };

    return (
        <form onSubmit={handleSubmit}>
            <div>
                <label htmlFor="name">Cookie Name:</label>
                <input
                    type="text"
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                />
            </div>
            <div>
                <label htmlFor="value">Cookie Value:</label>
                <input
                    type="text"
                    id="value"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    required
                />
            </div>
            <div>
                <label htmlFor="maxAge">Max Age (seconds):</label>
                <input
                    type="number"
                    id="maxAge"
                    value={maxAge}
                    onChange={(e) => setMaxAge(e.target.value)}
                />
            </div>
            <button type="submit">Set Cookie</button>
        </form>
    );
};

const CookieList = () => {
    const {cookies, deleteCookie} = useCookie();

    return (
        <div>
            <h2>Cookie List</h2>
            {Object.entries(cookies).map(([name, value]) => (
                <div key={name}>
          <span>
            {name}: {value}
          </span>
                    <button onClick={() => deleteCookie(name)}>Delete</button>
                </div>
            ))}
        </div>
    );
};

export default App;
