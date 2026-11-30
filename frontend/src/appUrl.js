// The two front doors (beta.39): the public website and the
// ZeroTape app are separate pages now. The website's way in is a
// real link to the app's own address, opened in a new tab; the
// app's one way back points at the website's address. Both default
// to the same-server shape — website at /, app at /app/ — and can
// be pointed at separate names at build time (VITE_APP_URL /
// VITE_WEBSITE_URL), which is what the Oracle build does when the
// app gets a name of its own.
export const APP_URL = import.meta.env.VITE_APP_URL || '/app/'
export const WEBSITE_URL = import.meta.env.VITE_WEBSITE_URL || '/'
