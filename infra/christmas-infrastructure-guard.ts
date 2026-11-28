import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Alchemy from 'alchemy'
import { Config, Effect, Layer } from 'effect'

import { CHRISTMAS_CLOUDFLARE_ACCOUNT_ID_VARIABLE } from './christmas-infrastructure-identifiers.ts'
import { localCloudflareProviders } from './local-providers.ts'
import { isLocalChristmasStage, parseChristmasInfrastructureStage } from './christmas-infrastructure-stage.ts'
import type { ChristmasInfrastructureStage } from './christmas-infrastructure-stage.ts'

/** The current Alchemy stage, or a defect naming the stages the app permits. */
const permittedChristmasStage: Effect.Effect<ChristmasInfrastructureStage, never, Alchemy.Stage> = Effect.gen(
  function* () {
    const stage = yield* Alchemy.Stage

    return yield* parseChristmasInfrastructureStage(stage).pipe(
      Effect.catchTag('SchemaError', () =>
        Effect.die(
          `Stage "${stage}" is not permitted. Use production, preview-<name>, or local, dev, test (optionally -<name>).`,
        ),
      ),
    )
  },
)

/** The account live stages deploy to, or a defect saying how to set it. */
const christmasAccountId: Effect.Effect<string> = Config.String(CHRISTMAS_CLOUDFLARE_ACCOUNT_ID_VARIABLE).pipe(
  Effect.map((accountId) => accountId.trim()),
  Effect.filterOrFail((accountId) => /^[0-9a-f]{32}$/u.test(accountId)),
  Effect.catch(() =>
    Effect.die(
      `Set ${CHRISTMAS_CLOUDFLARE_ACCOUNT_ID_VARIABLE} in .env to the 32-character ID of the Cloudflare account to deploy to.`,
    ),
  ),
)

/**
 * Dies unless the stage is permitted and the run is safe for it:
 *
 * - `alchemy dev` on a local stage runs offline and needs no credentials.
 * - `alchemy dev` on a live stage dies: it would write local rows into live state.
 * - Every other run (plan, deploy, destroy, drift, state) must resolve the
 *   app's Cloudflare account, including runs on a local stage, because
 *   `alchemy deploy --stage dev` creates real resources.
 *
 * Checks the account the credentials resolve, not `ALCHEMY_PROFILE`: with
 * `CI=true` Alchemy ignores profiles and reads the `CLOUDFLARE_*` variables.
 */
export const requireChristmasInfrastructure: Effect.Effect<
  void,
  never,
  Alchemy.Stage | Alchemy.AlchemyContext | Cloudflare.CloudflareEnvironment
> = Effect.gen(function* () {
  const stage = yield* permittedChristmasStage
  const { dev } = yield* Alchemy.AlchemyContext
  if (dev && isLocalChristmasStage(stage)) {
    return
  }
  if (dev) {
    return yield* Effect.die(`alchemy dev runs only local stages; "${stage}" is live. Use dev-<name>.`)
  }

  const expected = yield* christmasAccountId
  const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment
  if (accountId !== expected) {
    return yield* Effect.die(
      `Credentials resolve Cloudflare account ${accountId}, but ${CHRISTMAS_CLOUDFLARE_ACCOUNT_ID_VARIABLE} is ${expected}.`,
    )
  }
})

/**
 * Local stages keep state in `.alchemy/` on this machine; live stages use the
 * account's state store, pinned so a login that reaches several accounts
 * cannot read or write state in another one.
 */
const christmasState = Layer.unwrap(
  Effect.gen(function* () {
    return isLocalChristmasStage(yield* permittedChristmasStage)
      ? Alchemy.localState()
      : Cloudflare.state({ accountId: yield* christmasAccountId })
  }),
)

/**
 * `alchemy dev` on a local stage runs on credential-free local providers. Every other run builds the live
 * providers behind the guard.
 */
const christmasProviders = Layer.unwrap(
  Effect.gen(function* () {
    const stage = yield* permittedChristmasStage
    const { dev } = yield* Alchemy.AlchemyContext
    return dev && isLocalChristmasStage(stage)
      ? localCloudflareProviders()
      : Layer.effectDiscard(requireChristmasInfrastructure).pipe(Layer.provideMerge(Cloudflare.providers()))
  }),
)

/**
 * Options for the app's stack. The guard runs while Alchemy builds the
 * providers, which plan, deploy, destroy, drift and state commands all do
 * before reading state; destroy and drift never run the stack body, so a guard
 * there would miss them.
 */
export const christmasStackOptions = {
  providers: christmasProviders,
  state: christmasState,
}
