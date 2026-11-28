import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import {
  CHRISTMAS_PRODUCTION_STAGE,
  CHRISTMAS_WORKER_COMPATIBILITY_DATE,
  CHRISTMAS_WORKER_COMPATIBILITY_FLAGS,
  CHRISTMAS_WORKER_LOGICAL_ID,
} from "../infra/christmas-infrastructure-identifiers.ts";
import { ChristmasAssets, ChristmasDatabase, ChristmasPictures } from "../infra/christmas-resources.ts";
import { ImageStore } from "./server/images/ImageStore.ts";
import { LinkPreview } from "./server/links/LinkPreview.ts";
import { ListsApiNoDeps } from "./server/lists/http.ts";
import { Lists } from "./server/lists/Lists.ts";
import { handleRequest } from "./server/http/routes.ts";
import { withHeaders } from "./server/http/security-headers.ts";
import { Store } from "./server/persistence/Store.ts";

/** The address `alchemy dev` signs in as. */
const LOCAL_OWNER = "owner@example.test";

/**
 * Bundling for a Worker that renders Effect UI pages. Alchemy marks top-level calls in `@effect/*` packages as
 * pure, but `@effect/ui` registers `Query` with the runtime through one, and dropping it breaks every component
 * with queries at module load. These are Alchemy's defaults without the Effect UI packages.
 */
const effectUiBuild = {
  pure: { replaceDefaults: true, packages: ["effect", "@effect/platform*", "alchemy", "@alchemy.run/*", "@distilled.cloud/*"] },
} as const;

const emailList = (text: string): ReadonlySet<string> =>
  new Set(text.split(",").map((email) => email.trim().toLowerCase()).filter((email) => email.length > 0));

/** The Access-protected Worker: the API, the stored pictures, and the pages. */
export class ChristmasWorker extends Cloudflare.Worker<ChristmasWorker, {}>()(CHRISTMAS_WORKER_LOGICAL_ID) {}

export default ChristmasWorker.make(
  Effect.gen(function* () {
    if ((yield* Alchemy.ALCHEMY_PHASE) === "runtime") return { main: import.meta.url };
    const production = (yield* Alchemy.Stage) === CHRISTMAS_PRODUCTION_STAGE;
    const assets = yield* ChristmasAssets;
    // Live stages name their owners; `alchemy dev` signs everyone in as the local owner.
    const owners = production ? yield* Config.String("CHRISTMAS_OWNER_EMAILS") : LOCAL_OWNER;
    const hostname = production ? yield* Config.String("CHRISTMAS_HOSTNAME").pipe(Config.withDefault("")) : "";
    const currency = yield* Config.String("CHRISTMAS_CURRENCY").pipe(Config.withDefault("EUR"));
    return {
      main: import.meta.url,
      build: effectUiBuild,
      // Without a hostname the app lives on workers.dev, which Access protects the same way.
      ...(hostname === "" ? { workersDev: true } : { workersDev: false, domain: hostname }),
      access: {
        name: "Christmas lists",
        policies: [{ decision: "allow" as const, include: [...emailList(owners)].map((email) => ({ email: { email } })) }],
        sessionDuration: "720h",
        previews: false,
      },
      dev: { port: 1340, access: { aud: "christmas-dev", identity: { email: LOCAL_OWNER } } },
      env: { ASSETS: assets, CHRISTMAS_OWNER_EMAILS: owners, CHRISTMAS_CURRENCY: currency },
      compatibility: { date: CHRISTMAS_WORKER_COMPATIBILITY_DATE, flags: CHRISTMAS_WORKER_COMPATIBILITY_FLAGS },
      observability: { enabled: true, logs: { enabled: true, invocationLogs: true, persist: false } },
    };
  }),
  Effect.gen(function* () {
    const databaseResource = yield* ChristmasDatabase;
    const picturesResource = yield* ChristmasPictures;
    // These bind the database and bucket to the Worker. Their clients' raw bindings are typed as readable only inside
    // a request; the stores read theirs lazily, during requests, from the environment the clients read them from.
    yield* Cloudflare.D1.QueryDatabase(databaseResource);
    yield* Cloudflare.R2.ReadWriteBucket(picturesResource);
    const env = yield* Cloudflare.WorkerEnvironment;
    // SAFETY: Alchemy writes each binding under its name; the declarations above fix their kinds.
    const binding = <A>(name: string) => Effect.sync(() => env[name] as A);
    const pictures = ImageStore.layerR2(binding<R2Bucket>(picturesResource.LogicalId));

    const storage = Layer.mergeAll(Store.layerD1(binding<D1Database>(databaseResource.LogicalId)), pictures);
    const api = yield* HttpRouter.toHttpEffect(
      ListsApiNoDeps.pipe(
        Layer.provide(
          Layer.unwrap(Effect.map(binding<string>("CHRISTMAS_CURRENCY"), (currency) => Lists.layerNoDeps({ currency: currency ?? "EUR" }))),
        ),
        Layer.provide([storage, LinkPreview.layer.pipe(Layer.provide(FetchHttpClient.layer))]),
        Layer.provide(HttpServer.layerServices),
      ),
    );
    const picturesStore = yield* Effect.provide(Effect.service(ImageStore), pictures);

    return {
      fetch: Effect.gen(function* () {
        const request = yield* Cloudflare.Request;
        // Access stops everyone else at the edge. This makes sure the request came through it, as an owner.
        const access = yield* Cloudflare.Access.Context;
        const identity = access === undefined ? undefined : yield* access.getIdentity().pipe(Effect.orElseSucceed(() => undefined));
        const owners = emailList((yield* binding<string>("CHRISTMAS_OWNER_EMAILS")) ?? "");
        const email = identity?.email?.toLowerCase();
        if (email === undefined || !owners.has(email)) {
          return HttpServerResponse.fromWeb(withHeaders(new Response("Forbidden\n", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } })));
        }
        const assets = yield* binding<Fetcher>("ASSETS");
        return HttpServerResponse.fromWeb(yield* handleRequest({ api, pictures: picturesStore, assets }, request));
      }),
    };
  }).pipe(Effect.provide([Cloudflare.D1.QueryDatabaseBinding, Cloudflare.R2.ReadWriteBucketBinding])),
);
