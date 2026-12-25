import { assert, describe, it } from "@effect/vitest"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Tracer from "effect/Tracer"
import * as Settings from "@/settings/Settings.ts"
import * as Telemetry from "@/telemetry/Telemetry.ts"

/** The tracer that work under the layer has, in an environment that holds these variables and no others. */
const tracerWith = (env: Record<string, string>) =>
  Effect.tracer.pipe(
    Effect.provide(Telemetry.layer),
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnvRecord(env))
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

  it.effect("says which setting is wrong", () =>
    Effect.gen(function* () {
      for (const setting of ["NIGHTSHIFT_TRACES_PORT", "NIGHTSHIFT_DEVTOOLS_PORT"] as const) {
        const refused = yield* Effect.flip(tracerWith({ [setting]: "http://example.com" }))
        assert.deepStrictEqual(refused, new Settings.Wrong({ setting }))
      }
    })
  )
})
