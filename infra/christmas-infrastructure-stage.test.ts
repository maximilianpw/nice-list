import { describe, expect, it } from '@effect/vitest'
import { SecureRandom } from 'effect/crypto'
import { Effect, Exit } from 'effect'

import {
  generateIsolatedChristmasTestStage,
  isLocalChristmasStage,
  parseChristmasInfrastructureStage,
} from './christmas-infrastructure-stage.ts'

describe('ChristmasInfrastructureStage', () => {
  it.effect('accepts production, preview and local stages', () =>
    Effect.gen(function* () {
      for (const stage of ['production', 'preview-1', 'preview-max', 'local', 'dev', 'dev-max', 'test', 'test-0a1b2c']) {
        expect(yield* parseChristmasInfrastructureStage(stage)).toBe(stage)
      }
    }),
  )

  it.effect('rejects aliases, unnamed previews and malformed names', () =>
    Effect.gen(function* () {
      for (const stage of ['prod', 'live', 'Production', 'preview', 'preview-', 'dev_max', 'dev-Max', 'test-', 'test-a-', 'development']) {
        expect(Exit.isFailure(yield* Effect.exit(parseChristmasInfrastructureStage(stage)))).toBe(true)
      }
    }),
  )

  it.effect('treats only local, dev and test stages as local', () =>
    Effect.gen(function* () {
      for (const stage of ['local', 'dev', 'dev-max', 'test-0a1b2c']) {
        expect(isLocalChristmasStage(yield* parseChristmasInfrastructureStage(stage))).toBe(true)
      }
      for (const stage of ['production', 'preview-1']) {
        expect(isLocalChristmasStage(yield* parseChristmasInfrastructureStage(stage))).toBe(false)
      }
    }),
  )

  it.effect('generates distinct, valid test stages', () =>
    Effect.gen(function* () {
      const first = yield* generateIsolatedChristmasTestStage()
      const second = yield* generateIsolatedChristmasTestStage()

      expect(first).toMatch(/^test-[0-9a-f]{32}$/u)
      expect(second).not.toBe(first)
    }).pipe(Effect.provide(SecureRandom.layerWebCrypto)),
  )
})
