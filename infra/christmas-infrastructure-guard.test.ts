import * as Cloudflare from '@alchemy.run/cloudflare'
import { describe, expect, it } from '@effect/vitest'
import * as Alchemy from 'alchemy'
import { ConfigProvider, Effect, Exit, Redacted } from 'effect'

import { requireChristmasInfrastructure } from './christmas-infrastructure-guard.ts'
import { CHRISTMAS_CLOUDFLARE_ACCOUNT_ID_VARIABLE } from './christmas-infrastructure-identifiers.ts'

const appAccountId = 'a'.repeat(32)
const otherAccountId = '0'.repeat(32)

const runGuard = (run: {
  readonly stage: string
  readonly dev: boolean
  readonly accountId: string
  readonly configured?: string
}) =>
  Effect.exit(
    requireChristmasInfrastructure.pipe(
      Effect.provideService(
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromUnknown(
          run.configured === undefined ? {} : { [CHRISTMAS_CLOUDFLARE_ACCOUNT_ID_VARIABLE]: run.configured },
        ),
      ),
      Effect.provideService(Alchemy.Stage, run.stage),
      Effect.provideService(Alchemy.AlchemyContext, { dotAlchemy: '.alchemy', dev: run.dev, adopt: false }),
      Effect.provideService(
        Cloudflare.CloudflareEnvironment,
        Effect.succeed({
          type: 'apiToken' as const,
          apiToken: Redacted.make('test-token'),
          accountId: run.accountId,
          source: { type: 'env' as const },
        }),
      ),
    ),
  )

describe('requireChristmasInfrastructure', () => {
  it.effect('passes a live stage on the app account', () =>
    Effect.gen(function* () {
      const exit = yield* runGuard({ stage: 'preview-1', dev: false, accountId: appAccountId, configured: appAccountId })
      expect(Exit.isSuccess(exit)).toBe(true)
    }),
  )

  it.effect('passes alchemy dev on a local stage without checking the account', () =>
    Effect.gen(function* () {
      expect(Exit.isSuccess(yield* runGuard({ stage: 'dev-max', dev: true, accountId: otherAccountId, configured: appAccountId }))).toBe(true)
    }),
  )

  it.effect('dies when alchemy dev targets a live stage', () =>
    Effect.gen(function* () {
      const exit = yield* runGuard({ stage: 'production', dev: true, accountId: appAccountId, configured: appAccountId })
      expect(Exit.hasDies(exit)).toBe(true)
    }),
  )

  it.effect('dies when a non-dev run on a local stage resolves another account', () =>
    Effect.gen(function* () {
      expect(Exit.hasDies(yield* runGuard({ stage: 'dev-max', dev: false, accountId: otherAccountId, configured: appAccountId }))).toBe(true)
    }),
  )

  it.effect('dies on an unpermitted stage, even on the app account', () =>
    Effect.gen(function* () {
      const exit = yield* runGuard({ stage: 'prod', dev: false, accountId: appAccountId, configured: appAccountId })
      expect(Exit.hasDies(exit)).toBe(true)
    }),
  )

  it.effect('dies on a live run when no account is configured', () =>
    Effect.gen(function* () {
      expect(Exit.hasDies(yield* runGuard({ stage: 'production', dev: false, accountId: appAccountId }))).toBe(true)
    }),
  )

  it.effect('passes alchemy dev on a local stage with no account configured', () =>
    Effect.gen(function* () {
      expect(Exit.isSuccess(yield* runGuard({ stage: 'local', dev: true, accountId: otherAccountId }))).toBe(true)
    }),
  )

  it.effect('dies when credentials resolve another Cloudflare account', () =>
    Effect.gen(function* () {
      expect(Exit.hasDies(yield* runGuard({ stage: 'production', dev: false, accountId: otherAccountId, configured: appAccountId }))).toBe(true)
    }),
  )
})
