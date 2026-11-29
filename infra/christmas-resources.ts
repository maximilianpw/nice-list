import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Namespace from "alchemy/Namespace";
import * as Effect from "effect/Effect";
import {
  CHRISTMAS_ASSETS_WORKER_LOGICAL_ID,
  CHRISTMAS_DATABASE_LOGICAL_ID,
  CHRISTMAS_PICTURES_BUCKET_LOGICAL_ID,
  CHRISTMAS_PRODUCTION_DATABASE_NAME,
  CHRISTMAS_PRODUCTION_PICTURES_BUCKET_NAME,
  CHRISTMAS_PRODUCTION_STAGE,
  CHRISTMAS_WORKER_COMPATIBILITY_DATE,
  CHRISTMAS_WORKER_COMPATIBILITY_FLAGS,
  CHRISTMAS_WORKER_LOGICAL_ID,
} from "./christmas-infrastructure-identifiers.ts";

const isProduction = Effect.map(Alchemy.Stage, (stage) => stage === CHRISTMAS_PRODUCTION_STAGE);

/**
 * The stage's people and gifts. Production keeps a fixed name and is retained when the stack is destroyed; other
 * stages get generated names and go with their stack. Alchemy applies `migrations/` on every deploy and dev start.
 */
export const ChristmasDatabase = Effect.gen(function* () {
  const production = yield* isProduction;
  return yield* Cloudflare.D1.Database(CHRISTMAS_DATABASE_LOGICAL_ID, {
    migrations: "./migrations",
    primaryLocationHint: "weur",
    readReplication: { mode: "disabled" },
    ...(production ? { name: CHRISTMAS_PRODUCTION_DATABASE_NAME } : {}),
  }).pipe(Alchemy.RemovalPolicy.retain(production));
});

/** The stage's copies of product pictures, named and retained like the database. */
export const ChristmasPictures = Effect.gen(function* () {
  const production = yield* isProduction;
  return yield* Cloudflare.R2.Bucket(
    CHRISTMAS_PICTURES_BUCKET_LOGICAL_ID,
    production ? { name: CHRISTMAS_PRODUCTION_PICTURES_BUCKET_NAME } : {},
  ).pipe(Alchemy.RemovalPolicy.retain(production));
});

/**
 * Unroutable Worker holding the client build and its manifest, read only by the app Worker through a service
 * binding. A Worker that owns static assets doesn't receive `ctx.access` for them, so the Access-checked Worker
 * can't hold the files itself.
 */
export const ChristmasAssets = Cloudflare.Worker(CHRISTMAS_ASSETS_WORKER_LOGICAL_ID, {
  workersDev: false,
  compatibility: { date: CHRISTMAS_WORKER_COMPATIBILITY_DATE, flags: CHRISTMAS_WORKER_COMPATIBILITY_FLAGS },
  assets: { directory: "./dist/client", htmlHandling: "none", notFoundHandling: "none" },
});

/**
 * The Access application in front of the app Worker: only `owners` get in, by browser or by an MCP client. Managed
 * OAuth makes Access the OAuth server MCP clients sign in through, so the Worker sees the same identity either way.
 * Its tokens last 15 minutes and refresh silently for two weeks, re-checking the policy on each refresh.
 *
 * It keeps the logical address Alchemy gave the Worker's own `access: { policies }` application, `<Worker>/Access`,
 * which can't enable OAuth, so the deployed application is updated in place and keeps its `aud`.
 */
export const ChristmasAccess = (owners: ReadonlyArray<string>) =>
  Cloudflare.Access.Application("Access", {
    type: "self_hosted",
    name: "Nice List",
    policies: [{ decision: "allow" as const, include: owners.map((email) => ({ email: { email } })) }],
    sessionDuration: "720h",
    oauthConfiguration: {
      enabled: true,
      grant: { accessTokenLifetime: "15m", sessionDuration: "336h" },
      dynamicClientRegistration: {
        enabled: true,
        // Desktop and CLI clients listen on the loopback interface; the Claude apps and the self-hosted Executor
        // finish signing in on their own sites.
        allowAnyOnLocalhost: true,
        allowAnyOnLoopback: true,
        allowedUris: [
          "https://claude.ai/api/mcp/auth_callback",
          "https://claude.com/api/mcp/auth_callback",
          "https://executor.maximilian.pw/api/oauth/callback",
        ],
      },
    },
  }).pipe(Namespace.push(CHRISTMAS_WORKER_LOGICAL_ID));
