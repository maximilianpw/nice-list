import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import type { ImageStore } from "../images/ImageStore.ts";
import { imageKeyOf } from "../lists/Lists.ts";
import { renderPage } from "../pages/render.ts";
import { MCP_PATH } from "../mcp/http.ts";
import { serveMcp } from "../mcp/legacy.ts";
import { isFromBrowser, isSameOrigin, PAGE_CSP, PICTURE_CSP, withHeaders } from "./security-headers.ts";

/** What the Worker serves a request from, built once per isolate. */
export interface ChristmasRoutes {
  /** The JSON API under `/api/v1/` and the MCP endpoint at `MCP_PATH`, as one Effect HTTP app. */
  readonly api: Effect.Effect<HttpServerResponse.HttpServerResponse, unknown, HttpServerRequest.HttpServerRequest | Scope.Scope>;
  readonly pictures: ImageStore["Service"];
  /** The unroutable Worker holding the client build. */
  readonly assets: Fetcher;
}

const text = (body: string, status: number) => new Response(`${body}\n`, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** Runs the API or MCP endpoint for one web request, inside the current one. */
const callApi = (routes: ChristmasRoutes, request: Request): Effect.Effect<Response> =>
  routes.api.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
    Effect.map((response) => HttpServerResponse.toWeb(response)),
    Effect.scoped,
    Effect.catchCause((cause) => Effect.as(Effect.logError("API request failed", cause), text("Something went wrong", 500))),
  );

const servePicture = (routes: ChristmasRoutes, key: string) =>
  routes.pictures.get(key).pipe(
    Effect.map(Option.match({
      onNone: () => withHeaders(text("Not found", 404)),
      // Keys are never reused, so a picture can be cached for as long as the browser likes.
      onSome: ({ bytes, contentType }) =>
        withHeaders(new Response(bytes, { headers: { "Content-Type": contentType } }), {
          "Cache-Control": "private, max-age=31536000, immutable",
          "Content-Security-Policy": PICTURE_CSP,
          "Content-Disposition": "inline",
        }),
    })),
    Effect.catch(() => Effect.succeed(withHeaders(text("The picture is unavailable", 503)))),
  );

/**
 * The headers for one of the installable-app files at `pathname`, or null when it isn't one. The offline page is a
 * page like the others, so it gets their CSP.
 */
const installableAppFileHeaders = (pathname: string): Record<string, string> | null => {
  if (pathname === "/sw.js" || pathname === "/manifest.webmanifest") return { "Cache-Control": "no-cache" };
  if (pathname === "/offline.html") return { "Cache-Control": "no-cache", "Content-Security-Policy": PAGE_CSP };
  if (pathname === "/favicon.svg" || /^\/icons\/[a-z0-9-]+\.png$/u.test(pathname)) return { "Cache-Control": "private, max-age=86400" };
  return null;
};

/** Answers one request from the owner, whose identity the Worker already checked. */
export const handleRequest = (routes: ChristmasRoutes, request: Request): Effect.Effect<Response> =>
  Effect.gen(function* () {
    const { pathname } = new URL(request.url);
    const reading = request.method === "GET" || request.method === "HEAD";

    // MCP clients are programs, not pages. A browser always says where a request came from, so refusing any that
    // does keeps another site from using the owner's Access cookie to call tools.
    if (pathname === MCP_PATH) {
      if (isFromBrowser(request)) return withHeaders(text("Browser requests are refused", 403));
      return withHeaders(yield* serveMcp(request, (inner) => callApi(routes, inner)));
    }

    if (pathname.startsWith("/api/")) {
      if (!reading && !isSameOrigin(request)) return withHeaders(text("Cross-site requests are refused", 403));
      return withHeaders(yield* callApi(routes, request));
    }
    if (!reading) return withHeaders(text("Method not allowed", 405), { Allow: "GET, HEAD" });

    const pictureKey = imageKeyOf(pathname);
    if (pictureKey !== null) return yield* servePicture(routes, pictureKey);

    // Vite writes the client build under `/assets/`, with content hashes in the file names.
    if (pathname.startsWith("/assets/")) {
      const response = yield* Effect.promise(() => routes.assets.fetch(request));
      return withHeaders(response, response.ok ? { "Cache-Control": "private, max-age=31536000, immutable" } : {});
    }

    // The installable-app files Vite copies from `public/`. The service worker, manifest and offline page are checked
    // for updates on every load; the icons can be kept for a day.
    const appFileHeaders = installableAppFileHeaders(pathname);
    if (appFileHeaders !== null) {
      const response = yield* Effect.promise(() => routes.assets.fetch(request));
      return withHeaders(response, response.ok ? appFileHeaders : {});
    }

    const context = yield* Effect.context<never>();
    const handle = (inner: Request) => Effect.runPromiseWith(context)(callApi(routes, inner));
    const page = yield* renderPage(request, { assets: routes.assets, handle }).pipe(
      Effect.catchTag("ClientBuildUnavailable", () => Effect.succeed(text("The app's build is missing. Run `bun run build`.", 503))),
    );
    return withHeaders(page, { "Content-Security-Policy": PAGE_CSP });
  });
