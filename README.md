<div align="center">

<img src="public/icons/icon-192.png" alt="" width="96">

# 🎄 Nice List

**Who gets what, and where every gift is.**<br>
A private gift planner for everyone on your nice list, for Christmas and their birthdays, with every gift wrapped
until you choose to peek.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
  <img alt="The overview: a card per person, each gift drawn as a wrapped present with its status" src="docs/screenshots/overview.png" width="900">
</picture>

</div>

## 🎅 Santa's checklist

Every gift is somewhere between your browser and the tree. The app tracks where:

| | Status | What it means |
|---|---|---|
| 🛒 | **To buy** | On the list, not bought yet |
| 📦 | **Ordered** | Paid for, the shop is on it |
| 🚚 | **Shipped** | Somewhere in a sleigh |
| 📮 | **Ready for pickup** | Waiting at a locker or a counter. Go get it! |
| 🏠 | **At home** | Hidden in the wardrobe |
| 🎁 | **Wrapped** | Done. Under the tree |

- **One card per person** shows their gifts and a count like `1 to buy · 1 shipped · 1 to pick up`.
- **Birthdays too.** Give someone a birthday and they get a list for each one, beside their Christmas list. The
  overview shows the birthdays of the next 60 days, with a countdown and where their gifts are.
- **Every year keeps its own lists.** Each Christmas and each birthday is its own list, so last year's stay as they
  were. Switch years on the overview, or pick an occasion on a person's page. Ideas still to buy from an occasion
  that's over wait under "Still to buy from earlier" until you move them to an upcoming one.
- **Filter by status across everyone.** "Ready for pickup" gives you the whole pickup run in one screen.
- **Paste a link** and the app reads the shop's page for the title, price and picture, and keeps its own copy of the
  picture.
- **Peek-proof.** Gifts are drawn as wrapped presents. Pictures blur and names hide until you press *Unwrap all*, so
  nobody reading over your shoulder spoils the surprise.
- **Every gift gets its own wrapping.** The gift's ID seeds the paper: one of nine palettes (holly, pine, midnight,
  kraft, frost…), a pattern (dots, polka, stripes, pinstripes, gingham, diamonds), and a ribbon tied straight,
  off-centre or one way, plain, doubled or satin. The same gift always comes out in the same paper.
- **Budgets**, if you want them, sit quietly in the corner: `€118 / €120`, red when you've gone over. Each person
  has one for Christmas and one for birthdays, used every year. Every currency is counted on its own.
- **Light and dark**, following your system setting.
- **Ask your assistant.** Claude and other MCP clients can read and change your lists through `/mcp`, behind the
  same sign-in.
- **Install it like an app** on your phone or computer. It opens offline with what you last saw, handy at a pickup
  point with no signal.
- **Private.** It runs on your own Cloudflare account behind Cloudflare Access, so only the emails you list can open it.

## 📸 Have a look

| Wrapped, each in its own paper | Unwrapped |
|---|---|
| ![Mum's gifts, each wrapped in a different generated paper](docs/screenshots/person-wrapped.png) | ![Alice's gifts, unwrapped, with book covers](docs/screenshots/person-unwrapped.png) |

**The pickup run:** everything waiting to be collected, and who it's for.

![The overview filtered to "Ready for pickup"](docs/screenshots/pickup.png)

| Dark mode | On a phone |
|---|---|
| ![Alice's gifts in dark mode](docs/screenshots/person-dark.png) | <img alt="The overview on a phone" src="docs/screenshots/mobile.png" width="260"> <img alt="A person's page on a phone, dark" src="docs/screenshots/mobile-dark.png" width="260"> |

## 🦌 Host your own on Cloudflare

The app is one Cloudflare Worker with a D1 database (people and gifts), an R2 bucket (gift pictures) and a Cloudflare
Access application in front. [Alchemy](https://alchemy.run) creates all of it from `alchemy.run.ts`, so deploying
is a single command.

For a family's Christmas it fits within the free allowances of Workers, D1 and R2. Zero Trust's Free plan covers
up to 50 people signing in. See Cloudflare's [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[R2 pricing](https://developers.cloudflare.com/r2/pricing/) and [Zero Trust plans](https://www.cloudflare.com/plans/zero-trust-services/).

### What you need

- A [Cloudflare account](https://dash.cloudflare.com/sign-up).
- [Bun](https://bun.sh) 1.3 or newer.
- This repository: `git clone https://github.com/maximilianpw/nice-list && cd nice-list && bun install`

### 1. Turn on Zero Trust (once per account)

Access is part of Cloudflare Zero Trust, which needs an organisation before anything can be protected.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), open **Zero Trust** and choose a team name. It becomes
   `<team>.cloudflareaccess.com`, the address of your login page.
2. Pick the **Free** plan. Checkout asks for a payment method even on the free plan; you aren't charged.
3. Add an email login. New organisations only offer "log in with Cloudflare", which your family won't have. Go to
   **Zero Trust → Integrations → Identity providers → Add new → One-time PIN**. People then sign in by typing their
   email and the 6-digit code they're sent.

### 2. Configure

```sh
cp .env.example .env
```

| Variable | Required | What it is |
|---|---|---|
| `DEPLOY_ACCOUNT_ID` | yes | Your account ID (dashboard → *Account home* → ⋯ next to the account → *Copy account ID*). Deploys refuse any other account, so a login that also reaches a work account can't deploy there by mistake. |
| `OWNER_EMAILS` | yes | Comma-separated emails allowed in, e.g. `you@example.com,partner@example.com`. Access checks them at the edge, and the Worker checks them again. |

`.env` is git-ignored. Keep it that way.

Production is served at `CHRISTMAS_PRODUCTION_HOSTNAME` in `infra/christmas-infrastructure-identifiers.ts`, and
budgets are in euros (`APP_CURRENCY` in `src/domain/Person.ts`). Change those to host your own.

### 3. Log in and deploy

```sh
bunx alchemy login                          # opens a browser to authorise Alchemy on your Cloudflare account
bunx alchemy plan --stage production        # shows what will be created, without creating it
bunx alchemy deploy --stage production      # creates it, then prints the app's URL
```

Open the printed URL. Cloudflare asks for your email, sends a code, and the app opens. 🎉

### 📱 Install it on your phone

Nice List is a Progressive Web App. Once you've signed in:

- **iPhone or iPad (Safari):** Share → *Add to Home Screen*.
- **Android (Chrome):** ⋮ → *Install app* (or *Add to Home screen*).
- **Desktop (Chrome, Edge):** the install icon at the right of the address bar.

Long-press the icon on Android, or right-click it on desktop, for shortcuts to *Ready for pickup* and *To buy*.

A service worker (`public/sw.js`) keeps the last copy of each page you've opened, so the app opens without a
connection. That copy is shown only while you're offline, and changes need a connection. A page you haven't opened
on that device shows an offline notice instead. It lives on your device, so
install it only on devices you trust. Access sessions last 30 days, after which the app asks you to sign in again.

### 🤖 Ask your AI assistant

The app speaks the [Model Context Protocol](https://modelcontextprotocol.io) at `/mcp`, so an assistant can answer
"what's left to buy for Mum?" or plan the pickup run, and can add gifts and move them along. It has the app's own
tools: `overview`, `list_people`, `list_gifts`, `add_gift`, `update_gift`, `refresh_gift`, `remove_gift`,
`create_person`, `update_person` and `remove_person`. The two removes are marked destructive, so clients ask first.

Add `https://<your app's address>/mcp` as a remote MCP server, for example:

- **Claude (web, desktop, mobile):** Settings → Connectors → *Add custom connector*.
- **Claude Code:** `claude mcp add --transport http nice-list https://<your app's address>/mcp`

The client opens the same Access sign-in as the app, and only `OWNER_EMAILS` get through. Access issues the client a
15-minute token that renews itself for two weeks, re-checking your owner list each time; after that you sign in
again. The endpoint serves the stateless MCP revision `2026-07-28`, since a Worker keeps no sessions; clients that
speak only the older session-based revisions (back to `2025-03-26`) are served without a session. It refuses requests from browsers, so another site can't call it with
your Access cookie.

### Afterwards

- **Update:** `git pull && bun install && bunx alchemy deploy --stage production`. Database migrations in
  `migrations/` run during the deploy.
- **Add or remove people who can sign in:** change `OWNER_EMAILS` and deploy again.
- **Try changes safely:** `--stage preview-<name>` deploys an isolated copy with its own database and bucket. Only
  `production` uses your owner list, so a preview's Access policy lets nobody in until you change that.
  `bunx alchemy destroy --stage preview-<name>` removes it.
- **Tear down:** `bunx alchemy destroy --stage production` removes the Workers and the Access application. The D1
  database and R2 bucket are kept on purpose, so your list survives. Delete them in the dashboard if you mean it.
- **Deploy from CI:** set `CI=true`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and the variables above. With
  `CI=true` Alchemy reads the `CLOUDFLARE_*` variables instead of a login profile.

The stack refuses stage names other than `production`, `preview-<name>` and the local ones (`local`, `dev`, `test`)
before it reads any state. The guard is `infra/christmas-infrastructure-guard.ts`.

## 🧝 The elves' workshop

```sh
bun install
bun run dev      # builds the client, then runs everything locally on http://localhost:1340
bun run check    # typecheck, tests, build
```

`bun run dev` uses Alchemy's local D1, R2 and workerd. It needs no Cloudflare account, creates nothing remote, and
signs every request in as `owner@example.test`. After changing client code, run `bun run build` and restart
`bun run dev`. If a stopped dev server leaves its sidecar holding the ports, run
`pkill -f alchemy/src/Local/Sidecar.ts`.

**What's under the tree:**

- **UI:** [Effect UI](https://github.com/Effect-TS/ui) (`@effect/ui`, `@effect/ui-kit`) with Tailwind 4 and the
  [Maple Mono](https://github.com/subframe7536/maple-font) font, rendered on the server and hydrated in the browser.
- **Server:** [Effect](https://effect.website) 4 `HttpApi` with a typed client, Drizzle on D1, and pictures in R2.
- **Infrastructure:** [Alchemy](https://alchemy.run) 2. One stack holds D1, R2, an assets-only Worker, and the
  Access-protected app Worker.

Migrations are plain SQL files in `migrations/`. Add new ones as `0001_<change>.sql`, and keep
`src/server/persistence/schema.ts` in step. `AGENTS.md` has the conventions for working on the code.

### 🔗 How link previews work

The Worker fetches the pasted page itself, and only plain public `http(s)` addresses. It refuses IP literals, private
ranges, `localhost`, non-default ports and credentials in the URL. Pages are capped at 2 MB, pictures at 5 MB (AVIF,
GIF, JPEG, PNG or WebP), and each fetch gets 8 seconds. It reads Open Graph and Twitter tags first, then JSON-LD
`Product` data, then the page title and common product-image hints, and trims shop names and SEO noise off the title.
Some shops block automated fetches. Their gifts are still added from the link, and you can fill in the title, price
and picture by hand.

The screenshots use [books.toscrape.com](https://books.toscrape.com), a sandbox bookshop made for scraping practice.

## 📜 License

[MIT](LICENSE). Merry Christmas! ⛄
