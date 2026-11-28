import * as HtmlServer from "@effect/ui/html/HtmlServer";
import * as Router from "@effect/ui/Router";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { App } from "../../ui/App.ts";
import { AppRoute } from "../../ui/routes.ts";

/** The client entry's source path, as Vite's manifest keys it. */
const clientSource = "src/ui/entry.client.ts";

// Vite's manifest for the client build (`build.manifest`), keyed by source path.
const ClientManifest = Schema.Record(Schema.String, Schema.Struct({ file: Schema.String, css: Schema.optional(Schema.Array(Schema.String)) }));
type ClientEntry = (typeof ClientManifest.Type)[string];

/** The client build's manifest is missing, unreadable or lacks the entry: the page can't be served to hydrate. */
export class ClientBuildUnavailable extends Schema.TaggedError<ClientBuildUnavailable>()("ClientBuildUnavailable", {}) {}

const clientEntry = (assets: Fetcher, origin: string) =>
  Effect.tryPromise(() => assets.fetch(new Request(new URL("/manifest.json", origin))).then((response) => response.json())).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(ClientManifest)),
    Effect.flatMap((manifest) => Effect.fromNullishOr(manifest[clientSource])),
    Effect.mapError(() => new ClientBuildUnavailable()),
  );

/** An `HttpClient` that resolves the pages' relative API paths against `origin` and hands them to `handle`. */
const inProcessHttpClient = (origin: string, handle: (request: Request) => Promise<Response>) =>
  Layer.effect(HttpClient.HttpClient, Effect.map(HttpClient.HttpClient, HttpClient.mapRequest(HttpClientRequest.prependUrl(origin)))).pipe(
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(
      Layer.succeed(
        FetchHttpClient.Fetch,
        // `preconnect` is in Bun's type for `fetch` only; workerd has nothing to warm.
        Object.assign((input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input, init)), { preconnect: () => undefined }),
      ),
    ),
  );

/**
 * Makes the app installable. Access guards the manifest like everything else, and browsers fetch a manifest without
 * cookies unless told otherwise, hence `use-credentials`. The theme colours match the page, light and dark.
 */
const installableAppHead = [
  `<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">`,
  `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`,
  `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`,
  `<meta name="apple-mobile-web-app-title" content="Nice List">`,
  `<meta name="theme-color" media="(prefers-color-scheme: light)" content="#fffdf8">`,
  `<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#151412">`,
].join("");

const pageDocument = <Model>(page: HtmlServer.Rendered<Model>, client: ClientEntry): string => {
  const styles = (client.css ?? []).map((file) => `<link rel="stylesheet" href="/${file}">`).join("");
  return `<!doctype html>
<html ${page.htmlAttributes}>
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${installableAppHead}${page.head}${styles}</head>
  <body ${page.bodyAttributes}>
    <div id="app">${page.html}</div>
    <script type="application/json" id="state">${HtmlServer.serializeState(page.state)}</script>
    <script type="module" src="/${client.file}"></script>
  </body>
</html>`;
};

/** Whether the app has a page at `path`, rather than the catch-all. */
const isPage = (path: string): boolean => Option.match(AppRoute.resolve(path), { onNone: () => false, onSome: ({ notFound }) => !notFound });

/**
 * Renders the page for `request` with the state the browser hydrates. The render's queries call the API through
 * `handle`, the Worker's own handler for this same request, so they never leave the Worker.
 */
export const renderPage = (request: Request, services: { readonly assets: Fetcher; readonly handle: (request: Request) => Promise<Response> }) =>
  Effect.gen(function* () {
    const url = new URL(request.url);
    const path = `${url.pathname}${url.search}`;
    const client = yield* clientEntry(services.assets, url.origin);
    const page = yield* HtmlServer.renderToHtml(App, Router.props(AppRoute), { budget: "1500 millis" }).pipe(
      Effect.provide(Router.static({ routes: AppRoute, url: path })),
      Effect.provide(inProcessHttpClient(url.origin, services.handle)),
    );
    return new Response(pageDocument(page, client), {
      status: isPage(path) ? 200 : 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }).pipe(Effect.withSpan("Pages.render"));
