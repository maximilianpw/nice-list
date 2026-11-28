import { Config, Effect, Schema } from 'effect'
import { SecureRandom } from 'effect/crypto'

// No Alchemy import: Worker runtime code reads its stage through this module.

const suffix = '[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?'

/**
 * Every stage the app may run under.
 *
 * - `production`: live, fixed physical names, retained data.
 * - `preview-<name>`: live and isolated, with generated names; destroyable.
 * - `local`, `dev`, `test`, or one of them plus `-<name>`: Alchemy's local
 *   providers and local state, so development and tests run offline.
 *
 * Aliases such as `prod` or `live` are rejected, so a typo cannot select an
 * environment nobody recognizes.
 */
export const ChristmasInfrastructureStage = Schema.String.check(
  Schema.isPattern(new RegExp(`^(?:production|preview-${suffix}|(?:local|dev|test)(?:-${suffix})?)$`, 'u')),
).pipe(Schema.brand('ChristmasInfrastructureStage'))

/** A parsed Alchemy stage that cannot select an unrecognized environment. */
export type ChristmasInfrastructureStage = typeof ChristmasInfrastructureStage.Type

const decodeChristmasInfrastructureStage = Schema.decodeEffect(ChristmasInfrastructureStage)

/** Parses a stage received from Alchemy, a CLI argument, or configuration. */
export const parseChristmasInfrastructureStage = (
  input: string,
): Effect.Effect<ChristmasInfrastructureStage, Schema.SchemaError> => decodeChristmasInfrastructureStage(input)

/** Whether a stage runs only under Alchemy's local providers and local state. */
export const isLocalChristmasStage = (stage: ChristmasInfrastructureStage): boolean =>
  /^(?:local|dev|test)(?:-|$)/u.test(stage)

/** `ALCHEMY_STAGE` as Alchemy injects it into Workers, read with the same policy at runtime. */
export const christmasRuntimeStageConfig: Config.Config<ChristmasInfrastructureStage> = Config.schema(
  ChristmasInfrastructureStage,
  'ALCHEMY_STAGE',
)

/** A local `test-<32 hex>` stage, so each test run owns its own resources. */
export const generateIsolatedChristmasTestStage: () => Effect.Effect<
  ChristmasInfrastructureStage,
  Schema.SchemaError,
  SecureRandom.SecureRandom
> = Effect.fn('ChristmasInfrastructure.generateIsolatedTestStage')(function* () {
  const secureRandom = yield* SecureRandom.SecureRandom
  const entropy = (yield* secureRandom.uuidV4()).replaceAll('-', '').slice(0, 32)

  return yield* parseChristmasInfrastructureStage(`test-${entropy}`)
})
