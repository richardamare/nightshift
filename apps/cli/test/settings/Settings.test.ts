import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Settings from "@/settings/Settings.ts"

/** Reads a setting from an environment that holds these variables and no others. */
const from = <A, E, R>(env: Record<string, string>, setting: Effect.Effect<A, E, R>) =>
  setting.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnvRecord(env))))

const wrong = (setting: Settings.Wrong["setting"]) => new Settings.Wrong({ setting })

const optionalPorts = [
  ["NIGHTSHIFT_TRACES_PORT", Settings.tracesPort],
  ["NIGHTSHIFT_DEVTOOLS_PORT", Settings.devtoolsPort]
] as const

layer(BunServices.layer)("the settings", (it) => {
  it.effect("take the port from NIGHTSHIFT_PORT, from 1024 to 65535, and 4747 without it", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* from({}, Settings.port), 4747)
      assert.strictEqual(yield* from({ NIGHTSHIFT_PORT: "" }, Settings.port), 4747)
      assert.strictEqual(yield* from({ NIGHTSHIFT_PORT: "1024" }, Settings.port), 1024)
      assert.strictEqual(yield* from({ NIGHTSHIFT_PORT: "65535" }, Settings.port), 65_535)
      for (const value of ["0", "80", "1023", "65536", "1024.5", "-4747", "port", "4747x"]) {
        const refused = yield* Effect.flip(from({ NIGHTSHIFT_PORT: value }, Settings.port))
        assert.deepStrictEqual(refused, wrong("NIGHTSHIFT_PORT"), value)
      }
    })
  )

  it.effect("take the ports of traces and of DevTools under the same rule, and none without them", () =>
    Effect.gen(function* () {
      for (const [name, setting] of optionalPorts) {
        assert.deepStrictEqual(yield* from({}, setting), Option.none(), name)
        assert.deepStrictEqual(yield* from({ [name]: "" }, setting), Option.none(), name)
        assert.deepStrictEqual(yield* from({ [name]: "1024" }, setting), Option.some(1024), name)
        assert.deepStrictEqual(yield* from({ [name]: "65535" }, setting), Option.some(65_535), name)
        for (const value of ["0", "1023", "65536", "1024.5", "-4318", "port", "4318x", "http://example.com:4318"]) {
          const refused = yield* Effect.flip(from({ [name]: value }, setting))
          assert.deepStrictEqual(refused, wrong(name), `${name}=${value}`)
        }
      }
    })
  )

  it.effect("say what to set when a setting is wrong", () =>
    Effect.sync(() => {
      const port = wrong("NIGHTSHIFT_PORT")
      const home = wrong("NIGHTSHIFT_HOME")

      assert.strictEqual(port.message, "NIGHTSHIFT_PORT must be a whole number from 1024 to 65535.")
      for (const [name] of optionalPorts) {
        assert.strictEqual(wrong(name).message, `${name} must be a whole number from 1024 to 65535.`)
      }
      assert.strictEqual(home.message, "Set NIGHTSHIFT_HOME to the data folder, because HOME is not set.")
    })
  )

  it.effect("take the data folder from NIGHTSHIFT_HOME, made absolute, or from HOME", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path

      assert.strictEqual(yield* from({ NIGHTSHIFT_HOME: "/srv/data", HOME: "/home/u" }, Settings.home), "/srv/data")
      assert.strictEqual(yield* from({ NIGHTSHIFT_HOME: "data" }, Settings.home), path.resolve("data"))
      assert.strictEqual(yield* from({ HOME: "/home/u" }, Settings.home), "/home/u/.nightshift")
      assert.strictEqual(yield* from({ NIGHTSHIFT_HOME: "", HOME: "/home/u" }, Settings.home), "/home/u/.nightshift")
      assert.deepStrictEqual(yield* Effect.flip(from({}, Settings.home)), wrong("NIGHTSHIFT_HOME"))
    })
  )
})
