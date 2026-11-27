# Putting ZeroTape live — for free

ZeroTape can run live, around the clock, for **₹0**. The plan —
decided on 27 November 2026 — is **a free server from Oracle
Cloud**: a real server that never sleeps, with its own disk, so
ZeroTape's database stays exactly as it is built and the watchers
truly run all night. A setup script does the technical work; your
part is accounts and clicking.

Two Render shapes exist as **alternatives, not the plan** — they
are written down in the Appendix at the end, in short, for the day
they are ever wanted. Nothing below the Oracle steps is needed to
go live.

*The free-tier facts on this page were checked against the
providers' own pages on **27 November 2026**. Free tiers change;
if a number here ever disagrees with what a provider shows you,
believe the provider.*

---

# The plan — Oracle Cloud Always Free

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

Oracle asks for a **credit card, or a debit card that works like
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

1. Go to **duckdns.org**, sign in, and create **two** names:
   - `zerotape` → your console lives at **zerotape.duckdns.org**
   - `zerotape-api` → the brain lives at **zerotape-api.duckdns.org**

   (If those names are taken, pick your own pair and tell the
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
WEB_DOMAIN=yourname.duckdns.org API_DOMAIN=yourname-api.duckdns.org sudo -E bash oracle-setup.sh
```

The script (it is `deploy/oracle-setup.sh` in the repository, and
you can read every line) installs the tools, downloads the code,
writes the settings file with blanks for your secrets, starts the
backend as an always-on service, builds the console, and puts
**Caddy** in front of both — Caddy is a small free program that
gets the secure HTTPS certificates on its own, so within a few
minutes `https://zerotape.duckdns.org` answers with a proper lock
icon. It is safe to re-run: a re-run updates the code and restarts.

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

1. Open **https://zerotape.duckdns.org**. Choose **Continue with
   Google** and sign in with the address in `ZT_DEVELOPER_EMAILS`.
   You land as **Developer**.
2. Open the **Developer setup** panel and choose **issue the
   first Dean key** for the first department.
3. From there the Dean's own door takes over: she signs in,
   enters her key (or claims her part and is approved), names her
   department, adds her classes and courses, and her people get
   in from her setup screen. Nobody needs you for day-to-day keys.

---

## No card?

If the Oracle sign-up's card check is a wall — no card it
accepts, or you would rather not hand one over — ZeroTape can
still go live today, from **your own Mac**, with no card anywhere:

1. Run ZeroTape on your Mac the usual way (backend, then the
   console), with the same settings from the table below —
   sign-in on, your Google values in, your address as Developer.
2. Put it on the internet with a **free Cloudflare Tunnel**
   (Cloudflare's `cloudflared` program; the free tier needs no
   card). The tunnel gives your Mac a real **HTTPS** address —
   the kind Google sign-in asks for — and you put that address in
   the Google settings as the return address, exactly as Step 8
   describes for the Oracle names.
3. That is all. People sign in at that address, the watchers run,
   mail flows — the whole thing, from your desk.

The honest limit: **it is live while your Mac is awake and
online.** Shut the lid and ZeroTape sleeps with it; the watchers
watch again when it wakes. The Oracle path above stays the plan
of record for the true always-on brain — and moving later needs
**no rebuild**: the same settings values, the same database file,
carried to the server, and Step 6's script does the rest.

---

# The settings (the Oracle plan uses this list)

| Setting | What it is | What to put |
|---|---|---|
| `ZT_DB_PATH` | The database file | Set by the script (`/var/lib/zerotape/zerotape.db`) or by `render.yaml` (the disk) |
| `ZT_WATCHERS` | The always-on watchers | `on` |
| `ZT_WATCH_INTERVAL_SECONDS` | How often the watchers sweep | `900` (15 minutes) |
| `ZT_AI_PROVIDER` | The advisory AI provider | `local` to start (fully offline); the deciding core is deterministic either way |
| `ZT_AUTH` | The sign-in switch | `on` for the live site; `off` keeps the open demo doors |
| `ZT_AUTH_PROVIDER` | How people sign in | `google` on the live site; `test` is the practice double used by the tests |
| `ZT_COOKIE_SECURE` | Lets the sign-in work across the two web names | `on` on the live site (set by the script) |
| `ZT_GOOGLE_CLIENT_ID` | Half of the Google sign-in keys | From your Google Cloud project |
| `ZT_GOOGLE_CLIENT_SECRET` | The other half — keep it private | From your Google Cloud project |
| `ZT_SESSION_SECRET` | The secret that signs each sign-in session | Written fresh by the setup script; on Render, any long random line only you know |
| `ZT_DEVELOPER_EMAILS` | The Google addresses that sign in as Developer | Your Gmail address |
| `ZT_MAIL_ADDRESS` | The Gmail account ZeroTape sends from | `zerotape.ai@gmail.com` |
| `ZT_MAIL_APP_PASSWORD` | That account's App Password (the 16-letter one) | The App Password you already use locally |
| `ZT_MAIL_SENDER_NAME` | The name on ZeroTape's letters | `ZeroTape` |
| `ZT_CORS_ORIGINS` | The console's address, so the brain accepts its calls | Your console address |
| `ZT_CONSOLE_URL` | Where a person lands after signing in | Your console address |
| `VITE_API_BASE` | The backend's address (console build only) | Set by the setup script, or on the Render web service |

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
  service with a **persistent disk** for the database, the console
  as a static site, the same settings table above, deployed with
  **New → Blueprint** in Render and the Google redirect address
  set to the backend's `/auth/google/callback`. Nothing about the
  app changes — only where it lives.

*(Facts checked 27 November 2026: Render free — 750 instance
hours, spin-down after 15 idle minutes, no persistent disk, free
Postgres expires after 30 days. UptimeRobot free — 50 monitors,
5-minute checks, no card. Neon free — about 1 GB of storage and
100 compute hours a month per project, no card.)*
