# AGENTS.md

Nice List, a private Christmas gift tracker: Effect UI pages, an Effect `HttpApi`, D1 and R2, deployed with Alchemy behind
Cloudflare Access. See `README.md` for what it does and how to run it.

## Checks

- `bun run check` runs typecheck, tests and build. Run it before finishing any change.
- `bun run dev` runs the whole stack offline on the `local` stage. Use it to exercise UI or API changes through the
  real Worker.
- Effect UI docs for the pinned build: `node_modules/@effect/ui/AGENTS.md`. Effect docs: `node_modules/effect`'s
  sources, or `LLMS.md` and `ai-docs/` in the Effect repository.

## Safety

- Never run `alchemy deploy`, `plan`, `destroy` or `login`, or a remote migration, without the user's go-ahead for
  that run. `alchemy dev --stage local` is credential-free and fine.
- Never read or commit `.env`. Live runs are pinned to the account in `DEPLOY_ACCOUNT_ID` (set in
  `.env`); don't widen the guard in `infra/christmas-infrastructure-guard.ts`. The repo is public: no account IDs,
  emails or real gift data in code, docs, tests or screenshots. Production's own hostname
  (`CHRISTMAS_PRODUCTION_HOSTNAME`) is the one exception.
- Anything the link preview fetches is untrusted. Keep `fetchableAddress` (no private hosts, IP literals or
  non-default ports), the size and time limits, the picture type allowlist, and the sandbox CSP on `/images/`.

## Layout

```
alchemy.run.ts         the stack: data, assets Worker, app Worker
infra/                 stage/account guard, identifiers, resources, local providers
migrations/            plain SQL, applied by Alchemy in file order
src/worker.ts          the app Worker: bindings, Access check, layers; no logic
src/api/               the HttpApi contract, shared by server and UI
src/domain/            schemas, branded IDs, errors, pure functions, Query tags
src/server/<feature>/  services (Context.Service + layers) and their HTTP handlers
src/server/http/       request routing and security headers
src/server/mcp/        the MCP tools (tools.ts) and the /mcp endpoint over Lists (http.ts)
src/server/pages/      server rendering of the Effect UI app
src/ui/                App.ts, routes.ts, entry.client.ts
  queries/             one Query.Service per file
  components/          shared view pieces and style tokens
  <feature>/components/  feature components, each with the Commands it runs
  <feature>/services/  clients the UI's queries and commands use
  pages/               one component per route, mirroring the URL
test/                  domain, link parsing, API (HttpApiTest), routing
```

Import domain, queries and shared components through `#domain/*`, `#queries/*` and `#components/*`.

## Conventions

**Effect**
- Services are `Context.Service<X, {...}>()("christmas/X")` classes with static layers. `layerNoDeps` leaves the
  dependencies open for tests; concrete layers are named for what backs them (`layerD1`, `layerR2`, `layerMemory`).
- Use `Effect.fn("Service.method")` for traced operations and `Effect.fnUntraced` for hot or internal helpers.
  Fail with `return yield* new SomeError(...)`.
- Errors are `Schema.TaggedError` classes. Put the HTTP status on the error (`{ httpApiStatus: 404 }`), not in the
  handler. Storage failures are logged with their cause and surface as `StorageUnavailable` (503).
- Runtime code takes single bindings as `Effect`s (`Effect<D1Database>`, `Effect<R2Bucket>`), never the whole
  Worker env. Only `src/worker.ts` reads the env.
- Money is integer cents with an ISO 4217 currency on each gift. Totals are per currency and never converted.
- Every gift is for an `Occasion`: `{ kind: "christmas" | "birthday", year }` in `src/domain/Occasion.ts`. A birthday
  is always the birthday of the gift's own person, so there's no occasions table. Dates are counted in UTC, so the
  server render and hydration agree. Budgets are per person and per kind, not per year.

**Effect UI**
- Schemas are named `<Component>Props`, `Model`, `Message`, `Events`. Messages say what happened (`ClickedPicture`,
  `PastedLink`), not what to do. Don't add Noop messages; use `Command.asNoop` or `Component.noop`.
- Commands live in the file of the component that runs them, as `Command.Service`s whose layers come from
  `toLayer`. Queries are `Query.Service`s tagged with `ListsTag`, so a successful command refreshes the lists by
  invalidating the tag.
- Mount children with `Child(h, { key, props, onEmit })`. Pages are keyed by path.
- Gifts are wrapped unless the page's "Unwrap all" toggle or the gift's own tile says otherwise
  (`hidden = revealAll === flipped`). Wrapped means the picture blurs under a ribbon (or the tile is wrapping paper
  when there's no picture) and the name, shop and notes blur (`.gift-secret`). Keep wrapped as the default everywhere
  a gift appears.
- Each gift's paper and ribbon come from `giftWrapping(id)` in `src/ui/components/wrapping.ts`: the id seeds a
  generator that picks from curated palettes, gradient patterns and ribbon layouts, drawn by `.paper-*` and
  `.ribbon-*` in `src/ui/styles.css`. It must stay deterministic (the server render and hydration must match) and
  emit only values from its own lists. The page CSP blocks `data:` images, so patterns are gradients, not SVG.
- The app is a status planner first: who gets what, and where each gift is. Budgets are a secondary detail; don't
  give them bars or headlines. The look takes Giftful's gift grid and Giftwise's per-person rows (see the top of
  `src/ui/styles.css`). The font is Maple Mono everywhere. Use the theme tokens and the classes in
  `src/ui/components/styles.ts`. Menus and confirmations are `@effect/ui-kit` `Menu` and `Dialog`, not inline UI.
- Dark mode follows the system (`prefers-color-scheme`). The palette is the token block in `src/ui/styles.css`, so
  token utilities (`bg-page`, `text-ink`, …) switch on their own. Fixed Tailwind colours (status tints, text on
  filled buttons) need a `dark:` variant. Product pictures sit on `bg-photo`, which stays light because shops shoot on white.
- The app is installable (PWA): `public/manifest.webmanifest`, `public/sw.js`, `public/offline.html` and the icons,
  served by `installableAppFileHeaders` in `src/server/http/routes.ts`. The service worker never caches writes,
  errors or Access redirects; bump its cache names when changing what it stores. The offline page is shown for pages
  with no saved copy; it stands alone (no scripts, inline styles), so keep its colours in step with the tokens. The icons are rendered from
  `public/favicon.svg`; keep them in step with it.
- `bun run dev` serves the client build that existed when it started. After `bun run build`, restart it.
- The pinned `@effect/ui` (pkg.pr.new `87a704b`) predates parts of upstream `LLMS.md`: queries need explicit `args`
  and `error`, and `Command` modes are `concurrent | switch | queue`.

**MCP**
- `/mcp` serves only the stateless MCP revision (`2026-07-28`) through `McpServer.layerHttpRequestScoped`: a Worker
  keeps no sessions. Tools call `Lists`, like the API's handlers; when the API gains an operation, give it a tool.
- `src/server/mcp/legacy.ts` lets session-based clients (`2025-03-26` to `2025-11-25`, such as Executor's) in without
  a session: it answers `initialize` from `server/discover` and rewrites their later requests into the stateless form.
- Tool failures are the domain's tagged errors, returned as error results. Mark tools with `Tool.Readonly`,
  `Tool.Destructive`, `Tool.Idempotent` and `Tool.OpenWorld` (the shop-reading ones are open-world), and keep result
  numbers `Schema.Int` where they're whole, so the JSON Schema stays plain.
- The route refuses anything a browser sent (`isFromBrowser`), so pages and other sites can't use the Access cookie.

**Infrastructure**
- Every Worker is bundled with the `effectUiBuild` pure-annotation override in `src/worker.ts`. Without it,
  `@effect/ui`'s `Query` registration is dropped.
- Static files sit on an unroutable assets-only Worker behind a service binding. A Worker that owns static assets
  doesn't receive `ctx.access`.
- The Access application is `ChristmasAccess` in `infra/christmas-resources.ts`, declared at `ChristmasWorker/Access`
  (the address Alchemy's built-in `access: { policies }` used) so deploys update it in place. Keep that address and
  its managed OAuth, which is how MCP clients sign in. Alchemy reads it only on live stages, so it needs no local
  provider.
- New resources go in `infra/christmas-resources.ts`, with production names and retention decided there. Also add
  their kind to `infra/local-providers.ts`, or `alchemy dev` fails on them.
