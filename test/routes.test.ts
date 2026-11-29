import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { ImageStore } from "../src/server/images/ImageStore.ts";
import { handleRequest, type ChristmasRoutes } from "../src/server/http/routes.ts";
import { isSameOrigin, PAGE_CSP } from "../src/server/http/security-headers.ts";

const origin = "https://christmas.example.com";

const makeRoutes = Effect.gen(function* () {
  const pictures = yield* Effect.provide(Effect.service(ImageStore), ImageStore.layerMemory);
  yield* pictures.put("gifts/scarf", { bytes: new Uint8Array([1, 2, 3]), contentType: "image/jpeg" });
  const routes: ChristmasRoutes = {
    // Stands in for the API: answers every request it receives.
    api: Effect.succeed(HttpServerResponse.text("api")),
    pictures,
    // SAFETY: the routes only call `fetch`; the rest of Fetcher (connect, RPC) is never touched.
    assets: { fetch: async () => new Response("asset") } as unknown as Fetcher,
  };
  return routes;
});

describe("handleRequest", () => {
  it.effect("refuses API writes from other sites and passes the app's own through", () =>
    Effect.gen(function* () {
      const routes = yield* makeRoutes;
      const post = (headers: Record<string, string>) => new Request(`${origin}/api/v1/people`, { method: "POST", headers });
      assert.strictEqual((yield* handleRequest(routes, post({ "Sec-Fetch-Site": "cross-site" }))).status, 403);
      assert.strictEqual((yield* handleRequest(routes, post({}))).status, 403);
      const own = yield* handleRequest(routes, post({ "Sec-Fetch-Site": "same-origin" }));
      assert.strictEqual(own.status, 200);
      assert.strictEqual(yield* Effect.promise(() => own.text()), "api");
      assert.strictEqual(own.headers.get("Cache-Control"), "private, no-store");
    }));

  it.effect("passes MCP clients' requests to the endpoint and refuses browsers'", () =>
    Effect.gen(function* () {
      const routes = yield* makeRoutes;
      const post = (headers: Record<string, string>) => new Request(`${origin}/mcp`, { method: "POST", headers });
      const client = yield* handleRequest(routes, post({ "Content-Type": "application/json" }));
      assert.strictEqual(client.status, 200);
      assert.strictEqual(yield* Effect.promise(() => client.text()), "api");
      // A form on another site, and even the app's own pages, are browsers.
      assert.strictEqual((yield* handleRequest(routes, post({ "Sec-Fetch-Site": "cross-site" }))).status, 403);
      assert.strictEqual((yield* handleRequest(routes, post({ "Sec-Fetch-Site": "same-origin" }))).status, 403);
      assert.strictEqual((yield* handleRequest(routes, post({ Origin: "https://evil.example" }))).status, 403);
    }));

  it.effect("serves stored pictures sandboxed, and 404s unknown ones", () =>
    Effect.gen(function* () {
      const routes = yield* makeRoutes;
      const picture = yield* handleRequest(routes, new Request(`${origin}/images/gifts/scarf`));
      assert.strictEqual(picture.status, 200);
      assert.strictEqual(picture.headers.get("Content-Type"), "image/jpeg");
      assert.include(picture.headers.get("Content-Security-Policy") ?? "", "sandbox");
      assert.strictEqual((yield* handleRequest(routes, new Request(`${origin}/images/gifts/missing`))).status, 404);
      // Outside the pictures' key space, the path is a page, not a picture.
      assert.strictEqual((yield* handleRequest(routes, new Request(`${origin}/images/..%2Fsecret`, { method: "DELETE" }))).status, 405);
    }));

  it.effect("serves the installable-app files from the client build, the service worker uncached", () =>
    Effect.gen(function* () {
      const routes = yield* makeRoutes;
      const worker = yield* handleRequest(routes, new Request(`${origin}/sw.js`));
      assert.strictEqual(yield* Effect.promise(() => worker.text()), "asset");
      assert.strictEqual(worker.headers.get("Cache-Control"), "no-cache");
      const manifest = yield* handleRequest(routes, new Request(`${origin}/manifest.webmanifest`));
      assert.strictEqual(yield* Effect.promise(() => manifest.text()), "asset");
      // The offline page is saved by the service worker, so it's fetched fresh and locked down like any page.
      const offline = yield* handleRequest(routes, new Request(`${origin}/offline.html`));
      assert.strictEqual(yield* Effect.promise(() => offline.text()), "asset");
      assert.strictEqual(offline.headers.get("Cache-Control"), "no-cache");
      assert.strictEqual(offline.headers.get("Content-Security-Policy"), PAGE_CSP);
      const icon = yield* handleRequest(routes, new Request(`${origin}/icons/icon-192.png`));
      assert.strictEqual(icon.headers.get("Cache-Control"), "private, max-age=86400");
      // Anything else under /icons/ is a page path, not a file from the build.
      const other = yield* handleRequest(routes, new Request(`${origin}/icons/page.html`));
      assert.notStrictEqual(yield* Effect.promise(() => other.text()), "asset");
    }));
});

describe("isSameOrigin", () => {
  it("falls back to Origin when the browser sends no fetch metadata", () => {
    assert.isTrue(isSameOrigin(new Request(`${origin}/api`, { headers: { Origin: origin } })));
    assert.isFalse(isSameOrigin(new Request(`${origin}/api`, { headers: { Origin: "https://evil.example" } })));
  });
});
