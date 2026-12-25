import { assert, describe, it } from "@effect/vitest"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as TestClock from "effect/testing/TestClock"
import * as Tracer from "effect/Tracer"
import * as Settings from "@/settings/Settings.ts"
import * as Telemetry from "@/telemetry/Telemetry.ts"
import * as Receiver from "../program/receiver.ts"

/** The tracer that work under the layer has, in an environment that holds these variables and no others. */
const tracerWith = (env: Record<string, string>) =>
  Effect.tracer.pipe(
    Effect.provide(Telemetry.layer),
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnvRecord(env))
  )

/** Waits, on the clock of the computer, until there is one at least. */
const some = (count: () => number) =>
  Effect.sync(count).pipe(
    Effect.filterOrFail((reached) => reached > 0),
    Effect.eventually,
    TestClock.withLive
  )

describe("the layer of what is sent", () => {
  it.effect("is empty without a setting, so no exporter is built", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* tracerWith({}), Tracer.nativeTracer)
      assert.strictEqual(
        yield* tracerWith({ NIGHTSHIFT_TRACES_PORT: "", NIGHTSHIFT_DEVTOOLS_PORT: "" }),
        Tracer.nativeTracer
      )
      assert.notStrictEqual(yield* tracerWith({ NIGHTSHIFT_TRACES_PORT: "1024" }), Tracer.nativeTracer)
    })
  )

  it.effect("gives a send up that is not answered in 5 s", () =>
    Effect.gen(function* () {
      const collector = yield* Receiver.collector("never")
      yield* Effect.gen(function* () {
        yield* Effect.withSpan(Effect.void, "work")
        yield* TestClock.adjust("1 second")
        yield* some(() => collector.requests().length)
        yield* TestClock.adjust("4 seconds")
        assert.strictEqual(collector.givenUp(), 0)
        yield* TestClock.adjust("1 second")
        yield* some(collector.givenUp)
      }).pipe(
        Effect.provide(Telemetry.layer),
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          ConfigProvider.fromEnvRecord({ NIGHTSHIFT_TRACES_PORT: String(collector.port) })
        )
      )
    })
  )

  it.effect("says which setting is wrong", () =>
    Effect.gen(function* () {
      for (const setting of ["NIGHTSHIFT_TRACES_PORT", "NIGHTSHIFT_DEVTOOLS_PORT"] as const) {
        const refused = yield* Effect.flip(tracerWith({ [setting]: "http://example.com" }))
        assert.deepStrictEqual(refused, new Settings.Wrong({ setting }))
      }
    })
  )
})
