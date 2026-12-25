import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Cause from "effect/Cause"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as FailureLog from "@/failure/FailureLog.ts"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import * as Nightshift from "../program/nightshift.ts"

/** Runs the work where the causes it records are kept in this list. */
const keeping = <A, E, R>(causes: Array<string>, work: Effect.Effect<A, E, R>) =>
  work.pipe(
    Effect.provideService(Unforeseen.Recorder, (cause: Cause.Cause<unknown>) =>
      Effect.sync(() => {
        causes.push(Cause.pretty(cause))
      })
    )
  )

/** A defect whose cause is kept in the data folder `home`. */
const failing = (home: string) =>
  Effect.die(new Error("zanzibar")).pipe(
    Unforeseen.instead,
    Effect.exit,
    Effect.provide(FailureLog.layer),
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown({ NIGHTSHIFT_HOME: home }))
  )

layer(BunServices.layer)("a failure nobody foresaw", (it) => {
  it.effect("is recorded once, however many times an Unforeseen takes its place", () =>
    Effect.gen(function* () {
      const causes: Array<string> = []
      const work = Effect.die(new Error("zanzibar")).pipe(Unforeseen.instead, Unforeseen.instead)

      const exit = yield* keeping(causes, Effect.exit(work))

      assert.deepStrictEqual(exit, yield* Effect.exit(Effect.die(new Unforeseen.Unforeseen())))
      assert.strictEqual(causes.length, 1)
      assert.include(causes[0] ?? "", "zanzibar")
    })
  )

  it.effect("is not an error that was foreseen", () =>
    Effect.gen(function* () {
      const causes: Array<string> = []

      yield* keeping(causes, Effect.exit(Unforeseen.instead(Effect.fail("foreseen"))))

      assert.deepStrictEqual(causes, [])
    })
  )

  it.effect("is written for its owner only, and nothing more happens when it cannot be", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const folder = yield* Nightshift.newFolder
      const taken = path.join(folder, "file")
      yield* fileSystem.writeFileString(taken, "")
      const home = path.join(folder, "data")

      yield* failing(home)
      yield* failing(home)
      const unwritable = yield* failing(path.join(taken, "data"))

      const log = path.join(home, "failures.log")
      const written = yield* fileSystem.readFileString(log)
      assert.strictEqual(written.split("Error: zanzibar").length, 3)
      assert.strictEqual((yield* fileSystem.stat(log)).mode & 0o777, 0o600)
      assert.strictEqual((yield* fileSystem.stat(home)).mode & 0o777, 0o700)
      assert.deepStrictEqual(unwritable, yield* Effect.exit(Effect.die(new Unforeseen.Unforeseen())))
    })
  )
})
