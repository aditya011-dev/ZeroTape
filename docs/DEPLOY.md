# Putting ZeroTape live — for free

ZeroTape goes live in two steps, both for **₹0**:

**Today — from your own Mac.** No card, no domain, no new
account beyond a free Tailscale sign-in. Your Mac serves ZeroTape
to the internet through **Tailscale Funnel**, at a **stable**
HTTPS address that never changes between restarts — so Google
sign-in works and stays working. This is the front door, and the
first section below is its steps.

**The permanent home — Oracle Cloud Always Free.** A real server
that never sleeps, with its own disk, so the database stays
exactly as it is built and the watchers truly run all night. It
is the plan of record, **deferred until a card is available** for
Oracle's identity check (the card is asked for later, from
family — nothing is charged). When that day comes, **nothing
rebuilds**: the same settings values and the same database file
move to the server, and only the address changes.

Two Render shapes exist as **alternatives, not the plan** — they
are written down in the Appendix at the end, in short, for the day
they are ever wanted.

*The free-tier facts on this page were checked against the
providers' own pages on **27 November 2026** — Oracle, Render,
UptimeRobot, Neon and Tailscale alike. Free tiers change; if a
number here ever disagrees with what a provider shows you,
believe the provider.*

---

# Live today from your own Mac — Tailscale Funnel

**The honest line first: ZeroTape is live while your Mac is
awake and online.** Shut the lid and it sleeps with the Mac; open
it and everything — the watchers included — runs again. Nothing
is lost while it sleeps; the work simply waits.

What Funnel gives you (checked 27 November 2026): it is part of
Tailscale's **free Personal plan** (up to 6 users, personal use —
ZeroTape's class use fits); your address is
**https://<your-mac>.<your-tailnet>.ts.net** and it is **stable**
— the same after every restart, which is exactly what Google
sign-in needs; the HTTPS certificate is automatic; and **visitors
need nothing installed** — the address opens in any browser, like
any website. Funnel can share on three public doors (443, 8443,
10000) — ZeroTape uses two of them, one for the front doors and
one for the brain behind them. Tailscale does limit funnel speed
(they do not publish the number); for a class-sized console it
is not something you will feel.

**Two front doors, since beta.39.** ZeroTape has a **website**
(the public page) and an **app** (the sign-in and the console),
and they are separate pages now: the website's Enter buttons open
the app in a new tab, at the app's own address. On this Mac path
the two share the one funnel address — the website is the address
itself, and the app is the same address with **`/app`** on the
end. One server program (the preview in Step F) serves both.

## Step A — Install Tailscale on your Mac

1. Go to **tailscale.com/download**, install Tailscale for Mac,
   and open it.
2. Sign in (signing in with Google is fine) and let it connect.
   Your Mac now has a name in your private Tailscale network —
   the menu-bar icon shows it.
3. In Terminal, teach the short command once:

   ```
   echo 'alias tailscale="/Applications/Tailscale.app/Contents/MacOS/Tailscale"' >> ~/.zshrc
   source ~/.zshrc
   ```

## Step B — Open the two funnels, and read your address

1. In Terminal:

   ```
   tailscale funnel --bg 5173
   tailscale funnel --bg --https=8443 8000
   ```

   The first run opens a web page asking you to allow Funnel on
   your network — approve it; that is a one-time door. `--bg`
   means the funnels come back on their own after a restart.
   (Nothing needs to be running yet — a funnel with nothing
   behind it simply waits.)
2. Read your address:

   ```
   tailscale funnel status
   ```

   It shows your two public addresses, shaped like
   `https://adityas-macbook.tail1234.ts.net` (the front doors) and
   the same with `:8443` added (the brain). Write both down —
   the steps below call them **your console address** and **your
   brain address**. Your **app address** needs no writing down:
   it is your console address with `/app` on the end, like
   `https://adityas-macbook.tail1234.ts.net/app` — the website
   lives at the console address itself, and the app lives there.

## Step C — Put the live settings in once

In your ZeroTape clone, open (or make) the file
**`backend/.env`** — the same file your mail settings already
live in — and make sure these lines are in it, with your own
values where the words are in brackets:

```
ZT_AUTH=on
ZT_AUTH_PROVIDER=google
ZT_COOKIE_SECURE=on
ZT_SESSION_SECRET=[one long line of random letters and numbers that you make up once and keep]
ZT_DEVELOPER_EMAILS=[your own Gmail address]
ZT_CORS_ORIGINS=[your console address]
ZT_CONSOLE_URL=[your app address]
```

One line deserves a word: `ZT_CONSOLE_URL` is the **app**
address on purpose. Google returns a person to the brain (Step D
sets that address), and the brain then lands them in the app —
so this line names the app, not the website. `ZT_CORS_ORIGINS`
stays the console address: the app shares its origin here (it is
the same address with `/app` on the end), so the one line covers
both doors.

`ZT_GOOGLE_CLIENT_ID` and `ZT_GOOGLE_CLIENT_SECRET` join this
file in Step D. Your mail lines (`ZT_MAIL_*`) stay exactly as
they are.

## Step D — Make the Google sign-in keys

1. Go to **console.cloud.google.com** and make a project (any
   name — "ZeroTape" is fine).
2. Open **APIs & Services → OAuth consent screen** and fill the
   short form (app name ZeroTape, your email as the contact).
3. Open **APIs & Services → Credentials → Create Credentials →
   OAuth client ID**, choose **Web application**.
4. Under **Authorized redirect URIs**, add your brain address
   with this exact ending:

   ```
   [your brain address]/auth/google/callback
   ```

   (it looks like
   `https://adityas-macbook.tail1234.ts.net:8443/auth/google/callback`)
5. Google shows a **Client ID** and a **Client secret**. Add
   them to `backend/.env`:

   ```
   ZT_GOOGLE_CLIENT_ID=[the Client ID]
   ZT_GOOGLE_CLIENT_SECRET=[the Client secret]
   ```

## Step E — Build the website and the app once, with your brain address

In Terminal:

```
cd ZeroTape/frontend
VITE_API_BASE=[your brain address] npm run build
```

One build makes both pages — the website and the app — and bakes
your brain address into them, one time. (If your address ever
changes, this one command is the rebuild.)

## Step F — Start ZeroTape, in two Terminal windows

Window one — the brain:

```
cd ZeroTape/backend
python3 -m uvicorn app.main:app --port 8000
```

Window two — the website and the app (the one preview server
serves both doors):

```
cd ZeroTape/frontend
npx vite preview --port 5173
```

Leave both windows open while people are using ZeroTape.

## Step G — Your first sign-in, and the first Dean key

1. Open **your app address** in the browser (the website's Enter
   buttons open it too, in a new tab). Choose **Continue with
   Google** and sign in with the address in
   `ZT_DEVELOPER_EMAILS`. You land as **Developer**.
2. Open the **Developer setup** panel and issue the **first Dean
   key** for the first department.
3. From there the Dean's own door takes over: she signs in,
   enters her key (or claims her part and is approved), names
   her department, adds her classes and courses, and her people
   get in from her setup screen.

**The no-account alternative — Cloudflare quick tunnel.** If you
would rather not make even a Tailscale account: install
Cloudflare's `cloudflared` program (no card, no account) and run
`cloudflared tunnel --url http://localhost:5173` for the website
and the app (the one server carries both, the app at `/app`) and
the same with port 8000 for the brain. It works the same
way, with one real catch — **the address is new every time it
restarts**, so the Google return address (Step D) and the
website and app build (Step E) must be redone each time. That is why
Funnel, with its stable address, leads this page.

---

# The permanent home — Oracle Cloud Always Free

**Activate this when a card is available; nothing rebuilds —
only the address changes.** Your settings and your database file
carry over as they are; the setup script below does the
technical work, and your part is accounts and clicking.

## What you get

- A free **Arm server** that stays on all the time: Oracle's
  current Always Free allowance is **2 processors and 12 GB of
  memory** (older guides say 4 and 24 — Oracle lowered it in
  2026; 2 and 12 is still far more than ZeroTape needs), with
  **200 GB of disk** and plenty of traffic included. It does not
  expire and it does not sleep.
- The database lives on that disk, untouched: SQLite, exactly as
  built. Sign-ins, keys and the whole record survive restarts.
- One honest catch, in the open: Oracle may take back a free
  server that sits almost completely idle for a week (their rule
  looks at whether the machine stayed under about a fifth used
  for seven days straight). A live ZeroTape — watchers sweeping,
  people signing in — is not an idle machine, but the rule exists
  and you should know it.

## About the card

This is the one thing this section waits for — a card will be
arranged later, and these steps are ready for that day. Oracle
asks for a **credit card, or a debit card that works like
one**, when you sign up. This is only to prove you are a real
person: Oracle places a **small temporary hold (about $1, roughly
₹100)**, which your bank releases within a few days. **Nothing is
charged.** Prepaid and virtual cards are not accepted. One warning
from experience in India: **RuPay cards are usually declined**,
because the check runs as an international transaction — a Visa or
Mastercard works. Sign up from your normal home connection;
Oracle's checks dislike unusual network addresses.

## Step 1 — Make the Oracle account

1. Go to **oracle.com/cloud/free** and choose **Start for free**.
2. Fill in your details. **Choose your home region carefully** —
   it can never be changed afterwards. Pick the region closest to
   you that offers the free Arm server (for India, Mumbai or
   Hyderabad when they appear).
3. Verify with your card (see "About the card" above) and finish.
   Oracle takes a few minutes to ready the account.

## Step 2 — Launch the free server

1. In the Oracle console: **Instances** → **Create instance**.
2. Name it **zerotape**.
3. Image: **Ubuntu 24.04**.
4. Shape: open the list and choose the **Ampere** (Arm) shape
   named **VM.Standard.A1.Flex**, and set it to **2 OCPUs and
   12 GB** — the free allowance. (If it says "out of capacity",
   that is a known free-tier squeeze in busy regions: try another
   availability domain, or try again later. It is not you.)
5. Under **SSH keys**: choose **Generate a key pair for me** and
   **download both keys**. Keep the private key file safe — it is
   the only key to your server's door.
6. Create the instance. When it shows **Running**, note its
   **Public IP address** — you need it in Step 4.

## Step 3 — Open the doors

The server needs two doors open to the internet: **80** and
**443** (the web doors; 443 is the secure one Google sign-in
needs). Port 22 (the SSH door you use to manage it) is open
already.

1. Open your instance's page → its **subnet** → its
   **Security List** → **Add Ingress Rules**.
2. Add one rule: source `0.0.0.0/0`, destination port **80**.
3. Add the same rule again for port **443**.

(The setup script opens the matching doors in the server's own
firewall — this step is only Oracle's outer gate.)

## Step 4 — Your free web names (DuckDNS)

Your server's address is a bare number; Google sign-in needs a
real name with HTTPS. **DuckDNS** gives free names.

1. Go to **duckdns.org**, sign in, and create **three** names —
   one for each door (website, app and brain, since beta.39):
   - `zerotape` → your website lives at **zerotape.duckdns.org**
   - `zerotape-app` → your app lives at **zerotape-app.duckdns.org**
   - `zerotape-api` → the brain lives at **zerotape-api.duckdns.org**

   (If those names are taken, pick your own three and tell the
   setup script in Step 6 — it takes the names from you.)
2. For each name, set the address to your server's **Public IP**
   from Step 2.
3. DuckDNS shows a **token** on your page. You can add it to the
   server's settings later (as `DUCKDNS_TOKEN`) and the server
   will keep the names pointed at itself on its own.

## Step 5 — A read-only key for the code (GitHub)

The repository is private, so the server needs a key that can
**read** it — nothing more.

1. On GitHub: your picture → **Settings** → **Developer settings**
   → **Personal access tokens** → **Fine-grained tokens** →
   **Generate new token**.
2. Repository access: **Only select repositories** → **ZeroTape**.
   Permissions: **Contents — Read-only**. Generate it and copy it
   somewhere safe for the next step. You will use it once; the
   setup script never saves it.

## Step 6 — Run the setup script

Connect to your server from your Mac's Terminal (the key file is
the one you downloaded in Step 2):

```
ssh -i ~/Downloads/your-key-file.key ubuntu@YOUR-SERVER-IP
```

Then these three lines, one at a time (paste your GitHub token
from Step 5 into the first):

```
export GITHUB_TOKEN=paste-the-token-here
curl -sL -H "Authorization: Bearer $GITHUB_TOKEN" https://raw.githubusercontent.com/aditya011-dev/ZeroTape/main/deploy/oracle-setup.sh -o oracle-setup.sh
sudo -E bash oracle-setup.sh
```

If your DuckDNS names are not the defaults, name them as the
script starts:

```
WEB_DOMAIN=yourname.duckdns.org APP_DOMAIN=yourname-app.duckdns.org API_DOMAIN=yourname-api.duckdns.org sudo -E bash oracle-setup.sh
```

The script (it is `deploy/oracle-setup.sh` in the repository, and
you can read every line) installs the tools, downloads the code,
writes the settings file with blanks for your secrets, starts the
backend as an always-on service, builds the website and the app,
and puts **Caddy** in front of all three names — the website and
the app as separate sites, the brain as a pass-through — Caddy
is a small free program that gets the secure HTTPS certificates
on its own, so within a few minutes `https://zerotape.duckdns.org`
answers with a proper lock icon. The build tells the website
where the app lives (`VITE_APP_URL` = the app name) and the app
where the website lives, so each door points at the other's own
address. It is safe to re-run: a re-run updates the code and restarts.

## Step 7 — Fill in the settings

On the server, open the settings file:

```
sudo nano /etc/zerotape/zerotape.env
```

Most lines are already set by the script. Fill in these blanks
(the full table is at the end of this page):

- `ZT_DEVELOPER_EMAILS` — your Gmail address (you sign in as
  Developer).
- `ZT_MAIL_ADDRESS` and `ZT_MAIL_APP_PASSWORD` — the ZeroTape
  Gmail account and its App Password.
- `ZT_GOOGLE_CLIENT_ID` and `ZT_GOOGLE_CLIENT_SECRET` — from
  Step 8.

Save, then restart the brain:

```
sudo systemctl restart zerotape
```

## Step 8 — Make the Google sign-in keys

Google only lets the owner of a Google project create these,
which is why this step is yours.

1. Go to **console.cloud.google.com** and sign in.
2. At the top, open the project picker → **New Project**. Name it
   **ZeroTape** and create it. Make sure it is selected.
3. Left menu: **APIs & Services** → **OAuth consent screen**.
   Choose **External**; app name **ZeroTape**, your email as the
   support and developer contact. Save through the rest.
4. Left menu: **APIs & Services** → **Credentials** →
   **Create Credentials** → **OAuth client ID**.
5. Application type: **Web application**. Name it **ZeroTape web**.
6. Under **Authorized redirect URIs**, add exactly this (your own
   API name if you changed it in Step 4):

   `https://zerotape-api.duckdns.org/auth/google/callback`
7. **Create.** Copy the **Client ID** and **Client secret** into
   the matching lines of the settings file (Step 7), then restart
   the service once more.

Until these two values exist, the sign-in screen says honestly
that sign-in is not connected yet — nothing breaks.

## Step 9 — Your first sign-in, and the first Dean key

1. Open **https://zerotape-app.duckdns.org** — the app's own
   address (the website's Enter buttons open it too, in a new
   tab). Choose **Continue with Google** and sign in with the
   address in `ZT_DEVELOPER_EMAILS`. You land as **Developer**.
2. Open the **Developer setup** panel and choose **issue the
   first Dean key** for the first department.
3. From there the Dean's own door takes over: she signs in,
   enters her key (or claims her part and is approved), names her
   department, adds her classes and courses, and her people get
   in from her setup screen. Nobody needs you for day-to-day keys.

---

## No card yet?

That is the case today, and it is already answered: the
**Mac + Tailscale Funnel path at the top of this page** is the
front door — no card anywhere, a stable address, live while the
Mac is awake. This Oracle section wakes up the day a card is
available, and moving over needs no rebuild.

---

# The settings (every path uses this same list)

| Setting | What it is | What to put |
|---|---|---|
| `ZT_DB_PATH` | The database file | Set by the script (`/var/lib/zerotape/zerotape.db`) or by `render.yaml` (the disk) |
| `ZT_WATCHERS` | The always-on watchers | `on` |
| `ZT_WATCH_INTERVAL_SECONDS` | How often the watchers sweep | `900` (15 minutes) |
| `ZT_AI_PROVIDER` | The advisory AI provider | `local` to start (fully offline); the deciding core is deterministic either way |
| `ZT_AUTH` | The sign-in switch | `on` for the live site; `off` keeps the open demo doors |
| `ZT_AUTH_PROVIDER` | How people sign in | `google` on the live site; `test` is the practice double used by the tests |
| `ZT_COOKIE_SECURE` | Lets the sign-in work across the web names | `on` on the live site (set by the script) |
| `ZT_GOOGLE_CLIENT_ID` | Half of the Google sign-in keys | From your Google Cloud project |
| `ZT_GOOGLE_CLIENT_SECRET` | The other half — keep it private | From your Google Cloud project |
| `ZT_SESSION_SECRET` | The secret that signs each sign-in session | Written fresh by the setup script; on Render, any long random line only you know |
| `ZT_DEVELOPER_EMAILS` | The Google addresses that sign in as Developer | Your Gmail address |
| `ZT_MAIL_ADDRESS` | The Gmail account ZeroTape sends from | `zerotape.ai@gmail.com` |
| `ZT_MAIL_APP_PASSWORD` | That account's App Password (the 16-letter one) | The App Password you already use locally |
| `ZT_MAIL_SENDER_NAME` | The name on ZeroTape's letters | `ZeroTape` |
| `ZT_CORS_ORIGINS` | The website's and the app's addresses, so the brain accepts their calls | Your console address on the Mac path (one origin covers both doors); both names, comma-separated, on Oracle (set by the script) |
| `ZT_CONSOLE_URL` | Where a person lands after signing in | Your **app** address (set by the setup script on Oracle; the Render value carries `/app`) |
| `VITE_API_BASE` | The backend's address (website and app build) | Set by the setup script, or on the Render web service |
| `VITE_APP_URL` | The app's address, which the website's Enter buttons open in a new tab (build only) | `/app/` by default — right for the dev server, the Mac funnel and Render; the app's own name on Oracle (set by the setup script) |
| `VITE_WEBSITE_URL` | The website's address, which the app's one way back points at (build only) | `/` by default; the website's own name on Oracle (set by the setup script) |

---

# Appendix — the Render shapes (alternatives, not the plan)

Kept for the record only. **The plan is the Oracle path above.**

- **Render free, kept awake.** Deploy the two services from
  `render.yaml` without the disk (free services cannot have one),
  point a free **UptimeRobot** monitor at the backend's `/health`
  address (a ping every **5 minutes**) so it never sleeps inside
  Render's **750 free instance hours a month**, and move the
  database to a free hosted **Postgres** (for example **Neon**,
  about 1 GB free). The honest warnings: Render free has **no
  permanent disk** — its own files are wiped on every restart,
  redeploy and spin-down, so the database move is required, and
  **that move is not built yet** (ZeroTape's data layer is SQLite
  today); the hours only just stretch (one always-awake service
  uses about 730 of the 750); **mail cannot leave** from Render
  free, whose outbound mail ports are blocked; and Render itself
  says its free tier is not for production.
- **Paid Render, for later.** If a paid host is ever wanted,
  `render.yaml` already describes it: the backend as a web
  service with a **persistent disk** for the database, the website
  and the app as one static site, the same settings table above, deployed with
  **New → Blueprint** in Render and the Google redirect address
  set to the backend's `/auth/google/callback`. Nothing about the
  app changes — only where it lives.

*(Facts checked 27 November 2026: Render free — 750 instance
hours, spin-down after 15 idle minutes, no persistent disk, free
Postgres expires after 30 days. UptimeRobot free — 50 monitors,
5-minute checks, no card. Neon free — about 1 GB of storage and
100 compute hours a month per project, no card.)*
