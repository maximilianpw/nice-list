import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Command from "alchemy/Command";
import * as Provider from "alchemy/Provider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

const LOCAL_ACCOUNT_ID = "00000000000000000000000000000000";

const localEnvironment = Layer.succeed(
  Cloudflare.CloudflareEnvironment,
  Effect.succeed({
    type: "apiToken" as const,
    apiToken: Redacted.make("christmas-local-emulator-not-a-credential"),
    accountId: LOCAL_ACCOUNT_ID,
    source: { type: "env" as const, details: "Christmas local emulator" },
  }),
);

const localResourceProviders = Layer.mergeAll(
  Cloudflare.D1.DatabaseProvider(),
  Cloudflare.R2.BucketProvider(),
  Cloudflare.Workers.WorkerProvider(),
  Command.providers(),
);

const makeLocalProviderLayer = () =>
  Layer.effect(
    Cloudflare.Providers,
    Provider.collection([Cloudflare.D1.Database, Cloudflare.R2.Bucket, Cloudflare.Workers.Worker]),
  ).pipe(Layer.provideMerge(localResourceProviders), Layer.provideMerge(localEnvironment), Layer.orDie);

/**
 * Credential-free Cloudflare providers for `alchemy dev` on a local stage. Alchemy's full provider collection
 * resolves live credentials eagerly; these select the local D1, R2 and workerd implementations from the dev
 * Alchemy context, and hold no credential, so a stack built with them can't reach Cloudflare.
 */
export const localCloudflareProviders = (): ReturnType<typeof Cloudflare.providers> =>
  // SAFETY: Alchemy types a stack's providers as the complete Cloudflare collection. This layer supplies only the
  // D1, R2 and Worker providers the stack declares; a resource of another kind fails `alchemy dev` at once.
  makeLocalProviderLayer() as ReturnType<typeof Cloudflare.providers>;
