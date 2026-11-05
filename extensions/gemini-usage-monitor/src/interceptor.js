// Runs in MAIN world. Sole purpose: pass the CSRF token to content.js
// Wrapped in an IIFE: top-level const/function in a classic MAIN-world script
// become globals shared with the page and every other MAIN-world extension —
// a name collision would kill whichever script parses second, silently.
(function () {
    const INITIAL_RETRY_DELAYS_MS = [1000, 3000, 7000, 15000, 30000];
    const PERIODIC_REFRESH_MS     = 10 * 60 * 1000;

    function postToken() {
        const token = window.WIZ_global_data?.SNlM0e;
        if (token) window.postMessage({ type: 'GEMINI_AT_TOKEN', token }, '*');
    }

    // Aggressive initial retries to handle slow page loads (within first 30s).
    postToken();
    INITIAL_RETRY_DELAYS_MS.forEach(ms => setTimeout(postToken, ms));

    // Long-term periodic refresh to catch silent token rotation during long sessions.
    setInterval(postToken, PERIODIC_REFRESH_MS);

    // Respond to on-demand refresh requests from content.js (e.g., when fetch starts failing).
    window.addEventListener('message', (event) => {
        if (event.source !== window) return;
        if (event.data?.type === 'GEMINI_REFRESH_REQUEST') postToken();
    });
})();
