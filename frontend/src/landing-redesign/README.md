# ZeroTape landing redesign — React conversion

Preview conversion of the exported static page
`zerotape-landing-redesign.html` (tape-cut removal build v38) into plain
JS React (no TypeScript) for the ZeroTape frontend (React 19 + Vite +
Tailwind 3.4.19). **Not yet tested in the repo** — see "Unverified" below.
No GitHub, branch, push or merge was done; these files only live here.

## Copy-over mapping

After `git checkout main && git pull`, copy this whole folder into the
repo as `frontend/src/landing-redesign/` (a new folder, so it cannot
overwrite the beta.39 front door already in `src/landing/`):

| This file | Goes to |
|---|---|
| `Landing.jsx` | `frontend/src/landing-redesign/Landing.jsx` |
| `landing.css` | `frontend/src/landing-redesign/landing.css` |
| `components/*.jsx` | `frontend/src/landing-redesign/components/*.jsx` |
| `lib/motion.js` | `frontend/src/landing-redesign/lib/motion.js` |

## Install

From `frontend/`:

```bash
npm install gsap@3.12.5 lenis@1.1.18
```

No other new packages. The page degrades gracefully if these fail to
load (all content stays visible; demo, proof chain, tabs, FAQ and
marquees are vanilla React), and `prefers-reduced-motion` disables
motion entirely.

## Wire it in

In `frontend/index.html`, in `<head>` **before any CSS**, add the
pre-paint theme script (Night is the default when nothing is saved —
without this the page can flash Day on load). It reads the theme the
landing or the login saved in localStorage under the shared key
`zerotape-theme` (values `dark` / `light`), so the theme carries
over between the landing and the login:

```html
<script>try{var ztTheme=localStorage.getItem('zerotape-theme');if(ztTheme==='dark'||ztTheme==='light'){document.documentElement.setAttribute('data-theme',ztTheme);}else{document.documentElement.setAttribute('data-theme','dark');}}catch(e){document.documentElement.setAttribute('data-theme','dark');}</script>
```

There is no `index.html` in this folder — this script goes in the
repo's `frontend/index.html` (the landing's entry page), NOT in
`frontend/app/index.html` (the login already has the same script
there, reading the same `zerotape-theme` key). The two scripts are
identical except for the default: the landing defaults to `dark`
(Night), the login defaults to `light` — but once either page has
saved a theme, the saved value wins on both, so there is no flash
and no mismatch when clicking Enter to `/app/`.

Add the fonts the page uses (Archivo + Space Mono) if they are not
already there:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800;900&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet" />
```

Then render it, e.g. in `src/App.jsx`:

```jsx
import Landing from './landing-redesign/Landing'
// …render <Landing /> as the landing route/page
```

## Run

```bash
cd frontend
npm run dev
```

Open the local URL Vite prints (usually http://localhost:5173).

## Check it worked

- Page opens in **Night (dark)** theme on first visit; if a theme
  was saved (by the landing or by the login — same
  `zerotape-theme` localStorage key, values `dark` / `light`), it
  opens in that saved theme instead. The top-bar toggle reads
  "Day" (sun icon) in Night and flips to Day, where it reads
  "Night" — and the choice persists across reloads and carries
  over to the login at `/app/`.
- Nav shows six plain-text links (Why ZeroTape, The Machine, Meet The
  Table, Don’t Trust, Verify, What We Refuse, FAQ); scrolling fills
  the active one with its accent colour.
- Hero reads "Universities don't fail students on purpose. They fail
  them with paperwork. ZeroTape cuts it to zero tape." with
  "ZERO TAPE." highlighted — static only, nothing to tap or cut.
- In The Machine, "Next stage → Proposed" steps Case 1,205 one stage
  at a time; 0:00 PROPOSED reads "Student proposes 7 extra days…".
- FAQ ("Straight Answers") — all four answers closed on load.
- Proof chain verifies, Tamper breaks entry 2, Restore fixes it.

## Deliberate deviations from the source (do not "fix" these back)

- The source's tape-cut wording **does not appear anywhere** in
  these files (conversion brief). The second marquee and the finale
  use **"Zero tape"** instead; the hero's static "ZERO TAPE."
  highlight is unchanged. No tape-cut animation, no tap-to-cut, no
  auto-cut anywhere.
- **Tapwords:** the source defines tapword CSS/JS but contains zero
  tapword elements in its markup, so no tapword notes exist to copy
  and none were invented. `components/TapWord.jsx` ports the
  behaviour for later use.
- The source's GSAP **pin on #negotiation is not reproduced** — pinning
  a React-owned section can fight the stage cards in `Machine.jsx`.
  The staggered card entrance is kept.
- **Stage cards, v40–v41:** all five rest fully opaque with equal
  accent tints (`STAGE POP FIX` in `landing.css`), and the
  self-playing loop is removed — cards rest all-lit (fill 100%, dot
  at the end) and pop only on hover/focus (`HOVER-ONLY POP` in
  `landing.css`). No card moves without the cursor.
- Cursor, hero click-burst and tamper flash are re-implemented with
  the Web Animations API / rAF instead of GSAP, so they work even if
  GSAP fails to load. The finale's hollow-letter fill (which rewrote
  DOM nodes) is omitted; the finale scroll scrub is kept.
- "Enter The Console" buttons link to the GitHub repo, exactly as in
  the source — that is the source's placeholder, not a real console URL.
- No personal-name credits anywhere; no capstone wording anywhere.

## Unverified — check on the PC

- `npm run build` and the served page were **not** run (no access to
  the PC/repo here). Run `npm run dev`, then `npm run build`, and
  check the items above plus: GSAP/Lenis load, Lenis anchor scrolling,
  stage-card entrance, and the page with GSAP blocked (should still
  show all content statically).
- `landing.css` is global page CSS (body, `:root`, theme tokens) —
  confirm it does not clash with the app's existing styles when both
  are loaded; it is only imported by `Landing.jsx`.
