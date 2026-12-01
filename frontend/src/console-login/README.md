# ZeroTape console login + console — React conversion

Preview conversion of the exported static page
`zerotape-console-prototype.html` (current live version, shared at
`https://muse.ai/s/zerotape-console-prototype-qxb6xcvxf7jbxsxu/ch9NhI77L3dszhUH5Vpf8xi8eTDCs2n46JmshMpiVbQ`)
into plain JS React (no TypeScript) for the ZeroTape frontend
(React + Vite, Tailwind, beta.39 main, JS not TS).
**Not yet tested in the repo** — see "Unverified" below.
No GitHub, branch, push or merge was done; these files only live here.

## What it is

The split-screen login from the prototype, with the working console
behind it. Login: Google button → seat picker → Enter, or email link →
"Check your inbox" (demo inbox stand-in, resend 30s) → seat picker →
Enter. No password anywhere. Enter shows "Opening your console…"
+ skeleton, then the console. Sign out in the console returns to login.

Console (prototype, synthetic demo data, in-memory only): role-aware
Home for Dean / Teacher / Mentor / Student / Assistant / Developer
(Mentor = Teacher, identical access), Decisions with the Case 1,205
stepper (Proposed → Objected → Countered → Voting → Sealed), Courses
& Subjects (add form hidden for Student, codes immutable), per-seat
Jobs (Dean-only Remind), The Centre (answers from the record), and a
hash-chained Audit Log (demo hashes only — see `data.js`, NOT real
SHA-256).

Kept exactly from the prototype:

- Split-screen login + intro copy: "Universities don't fail students
  on purpose. They fail them with paperwork. ZeroTape cuts it to
  zero tape." — six agents, SHA-256 audit log, Groq + Gemini as
  veto-only referees, "Don't trust, verify."
- Off-shade themes, not opposite: light — left paper `#fdfcf7`,
  right sage `#c8d6bd`; dark — left pine `#16241a`, right deeper
  green `#1e4d2e` (gradient `#256338` → `#1e4d2e` → `#183d24` →
  `#14301e`), clearly distinct from the left pine.
  Night/Day toggle saved in localStorage (`zerotape-theme`, theme
  only), restored before first paint, 0.45s cross-fade.
- Square cursor, 38px: 1.35× hover grow (green), 0.55× press snap,
  170ms minimum hold, green fill. Desktop pointer only; off on touch
  and under `prefers-reduced-motion`. No npm deps — plain
  `requestAnimationFrame` + velocity spring.
- Entrance stagger, 150–250ms hover/press easing, console view
  cross-fades, Decisions stage fade, audit entries slide in.
- Keyboard tab order Google → email → email button → seats → Enter,
  Enter submits, validation error (exact copy): "That doesn’t look
  like a university email — check it and try again."
- Loading "Opening your console…" + skeleton, honest error state
  "Console isn't reachable right now, try again" (labelled demo step).
- Trust line under the form: "Students are email-only. No auto
  grades. No misconduct verdicts."
- No "Try as" demo-seat chips — those were removed. The seat picker
  is the normal radio list.
- Dark (Night) polish, light untouched: left panel near-black deep
  green gradient (`#08170e` → `#060f08` → `#040a06` → `#030805`,
  background `#040a06`) with a soft radial green glow behind the
  form and a clear 24px dot grid, bigger bolder "Sign in"
  (`clamp(42px,5.4vw,74px)`), clearer borders/hover/focus on the
  Google button and email field; right panel lifted lighter deep
  pine gradient (`#223a29` → `#1e3023` → `#1a2c20`,
  `--art-grad: #1e3023`) with a softened green glow pooled behind
  the hero headline and a hairline-anchored top/intro/footer
  rhythm. The right-panel footer now shows only
  "Chitkara University" (right-aligned) — "Final-year capstone"
  was removed. The top-bar brand is the user's supplied ZeroTape
  logo images (`zerotape-logo.png` white wordmark for Night and
  `zerotape-logo-light.png` ink wordmark for Day, both 458×80, in
  this folder — copy both to `src/console-login/` with the rest;
  imported in `ConsoleLogin.jsx` as `logoUrl` / `logoLightUrl`),
  34px tall, a link to the landing page (`href="/"` in
  `ConsoleLogin.jsx`, same tab, aria-label "Back to ZeroTape home")
  — on the PC that goes from `localhost:5173/app/` back to
  `localhost:5173/`. The logo's dark background is colour-keyed out
  to transparent white (Night) / ink (Day) variants — no pill, no
  chip, no background in either theme, it sits flat on the header.
  The top bar itself copies the landing's top bar exactly: 68px
  tall (60px on phone), paper colour-mix 80% + blur, hairline.
- Hero unified — Day is the reference, Night matches it exactly:
  the right-panel hero is set on five lines
  ("Universities don't fail / students on purpose. / They fail them
  with / paperwork. ZeroTape / cuts it to zero tape.", one
  `.hl` block span per line in `components/Login.jsx`) at one shared
  size for both themes — `min(clamp(30px,8.8cqw,92px),9dvh)`,
  line-height `.98` — with identical padding/margins in Day and
  Night (see the HERO UNIFIED block at the end of
  `ConsoleLogin.css`). Only colours differ between themes, never
  size, line breaks, spacing or rhythm. The old per-theme hero
  sizes (7.9dvh dark cap) are superseded by this block.
- Landing alignment: the login uses the landing's own system so
  landing → login reads as one continuous site — Fraunces display
  face on headings, Inter for UI/body, JetBrains Mono for kickers
  and labels, 68px top bar with the same 34px brand mark and
  `clamp(16px,4vw,48px)` gutters, landing type/button scale (see
  the LANDING ALIGNMENT block at the end of `ConsoleLogin.css`).
  The theme is carried over via the same `zerotape-theme`
  localStorage key + pre-paint script — see the note below.

## Files in this folder

| File | What it is |
|---|---|
| `ConsoleLogin.jsx` | Root: header (brand + theme toggle), theme state + localStorage, switches between Login and Console, sign out |
| `zerotape-logo.png` / `zerotape-logo-light.png` | Top-bar brand logo (458×80 each, supplied by the user, dark background keyed out to transparent white Night / ink Day) — imported by `ConsoleLogin.jsx`; copy both to `src/console-login/` with the rest |
| `ConsoleLogin.css` | All theme tokens, cursor, animation, login + console styles — ported verbatim from the prototype's `<style>` block |
| `data.js` | Synthetic demo data only: seats, Case 1,205 stages, per-role Home, courses, jobs, audit seed, `centreAnswer`, `demoHash` (NOT real SHA-256) |
| `components/Login.jsx` | Split-screen login: auth / seat / link / loading / error steps, Google, email validation + 30s resend, seat radio list, trust line, intro panel |
| `components/Console.jsx` | Working console: Home, Decisions stepper, Courses, Jobs, The Centre, Audit Log, sign out |
| `components/SquareCursor.jsx` | 38px square cursor trailer (hover spring 1.35×, press snap 0.55× / 170ms / green fill) |
| `components/ThemeToggle.jsx` | Night/Day toggle — both moon/sun SVGs in markup with explicit hex strokes, shown by `[data-theme]` |
| `README.md` | This file |

## Copy-over mapping

After `git checkout main && git pull`, copy this whole folder into the
repo as `frontend/src/console-login/` (a new folder, so it cannot
overwrite the beta.39 app already in `src/`):

| This file | Goes to |
|---|---|
| `ConsoleLogin.jsx` | `frontend/src/console-login/ConsoleLogin.jsx` |
| `ConsoleLogin.css` | `frontend/src/console-login/ConsoleLogin.css` |
| `data.js` | `frontend/src/console-login/data.js` |
| `components/*.jsx` | `frontend/src/console-login/components/*.jsx` |
| `README.md` | keep here only — do NOT copy into the repo |

## Install

No new npm packages. No `npm install` step. The only runtime
dependency is the React + Vite setup already in `frontend/`.

Add the fonts the page uses — the landing's exact trio, Fraunces
(display) / Inter (UI + body) / JetBrains Mono (kickers, labels,
tags) — if they are not already in `frontend/app/index.html` or
`frontend/index.html` (same Google Fonts link the landing uses):

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..900&family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet" />
```

## Wire it in

### 1. Pre-paint theme script — do this first

In `frontend/app/index.html`, in `<head>` **before any CSS**, add:

```html
<script>try{var ztTheme=localStorage.getItem('zerotape-theme');if(ztTheme==='dark'||ztTheme==='light'){document.documentElement.setAttribute('data-theme',ztTheme);}}catch(e){}</script>
```

Without this the page can flash the wrong theme on load. The
prototype default is light (`data-theme="light"` on `<html>` in the
exported file); the saved choice overrides it before first paint.

**Theme carry-over from the landing — separate landing change, NOT
in this zip:** the landing's theme toggle in the landing React files
is session-only — it does not write `localStorage`. So for a Night
landing to open a Night login (and vice versa), the landing must
also use the same `zerotape-theme` localStorage key: on toggle, the
landing should `localStorage.setItem('zerotape-theme', theme)`, and
on load it should read that key before first paint, exactly as this
login does. Until that landing change is made, the login will open
in the theme last saved *by the login itself*, not the landing's
current theme.

### 2. Render it — as the app route, without breaking beta.39

Beta.39 already serves the app at `/app` (`frontend/app/index.html`
+ `src/main-app.jsx`) and the website at `/`. This is a **preview
replacement for the app route only** — do not touch the website
(`src/landing/`, `src/App.jsx` landing route) or the landing
redesign (`src/landing-redesign/`).

In `frontend/src/main-app.jsx`, replace the existing console/app
render with:

```jsx
import ConsoleLogin from './console-login/ConsoleLogin'

// …inside the app root, instead of the current console component:
<ConsoleLogin />
```

If `main-app.jsx` currently imports a console component, remove that
import and leave everything else (router, providers, `api.js` imports)
alone. `ConsoleLogin.jsx` does **not** import `api.js` and makes **no**
network calls — it is in-memory demo data only, so it cannot break the
real backend wiring while it is a preview.

To go back: revert that one import/render in `main-app.jsx` and delete
`frontend/src/console-login/`.

### 3. Run

```bash
cd frontend
npm run dev
```

Open the local URL Vite prints (usually http://localhost:5173,
app at `/app`).

## Check it worked

- Login opens in the saved theme (light by default on first visit);
  the top-right toggle reads "Night" in light / "Day" in dark, with
  a visible moon / sun icon next to it in both themes, and flips with
  a 0.45s cross-fade. Reload — the theme you left is the theme you get.
- Left is paper `#fdfcf7`, right is sage `#c8d6bd` in light; left is
  pine `#16241a`, right is deeper green `#1e4d2e` in dark.
- Fit and scale: the login fits one screen at desktop with no page scroll —
  body is `100dvh`, and every size follows the landing redesign's own system
  (LANDING SCALE MATCH block at the end of `ConsoleLogin.css`): "Sign in"
  is `clamp(34px,5vw,68px)` / 900 / lh 1.0, the right-panel headline is
  `clamp(32px,12cqw,96px)` / lh .98 capped at `8dvh`, buttons and inputs are
  48px, body text is 15px / 1.55, kicker `clamp(11px,1.4vw,13px)`,
  top bar 68px, gutters `clamp(16px,4vw,48px)`, seat/console rows 44px.
  Below 820px wide it stacks and scrolls normally; on short screens
  (≤860px high) it tightens further. The console itself scrolls internally.
  The error-step h1 has no inline size — it follows the heading scale.
  In dark, the left panel should show a soft green glow behind the
  form and a readable dot grid (not a flat void), the right panel a
  deeper-green gradient with a glow behind the headline, and the
  footer only "Chitkara University" on the right — no
  "Final-year capstone". Headings render in Fraunces, body in Inter,
  kickers/labels in JetBrains Mono.
- Moving the mouse shows a thin 38px square outline following it;
  hovering a button grows it to 1.35× and turns it green; holding a
  click shrinks it to 0.55× and fills it green for at least 170ms.
- "Continue with Google" → seat picker → "Enter the console" →
  "Opening your console…" + skeleton → console home for that seat.
  Email with a bad address shows the exact validation error above;
  a good address shows "Check your inbox" with Resend counting down
  from 30s.
- In the console, Decisions advances Case 1,205 one stage at a time
  to Sealed (and adds an audit entry); Courses add form is hidden
  for Student; Jobs Remind appears only as Dean; Sign out returns
  to the login.
- "Demo: preview the console-unreachable error" (seat step) shows
  "Console isn't reachable right now, try again" with Try again /
  Back to seat picker.

## Do NOT do yet

- Do **not** wire this to the real backend. There are no real
  endpoints here — `api-contract.md` is frozen, and the real auth
  (Google sign-in + role keys, beta.34) is Aditya's. If an API change
  seems needed, stop and flag Aditya first — he updates
  `docs/api-contract.md` + `docs/decisions.md` before anyone builds
  against it.
- Do **not** present the audit hashes as real SHA-256. `demoHash` in
  `data.js` is a toy hash for the prototype chain display only.
- Do **not** merge to main without Aditya — same rule as PR #2
  (landing redesign). Push to a new branch and open a PR for review.

## Unverified

- **No build or served-page check was run by Muse.** `npm run dev`
  was not run against these files, and the repo was not edited.
  Run the checks above on Pranjay's PC after copying.
- The CSS was ported verbatim from the prototype export; class names
  are global (`.btn`, `.card`, `.step`, …) and could collide with the
  beta.39 app's existing styles if both are imported on the same page.
  If a collision shows up, scope the import to the app route only
  (step 2 above) and do not import `ConsoleLogin.css` on the website.
