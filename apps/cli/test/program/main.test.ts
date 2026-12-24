import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Stream from "effect/Stream"

describe("the nightshift program", () => {
  it.effect("prints its help", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path
      const main = yield* path.fromFileUrl(new URL("../../src/main.ts", import.meta.url))
      const program = yield* ChildProcess.make(main, ["--help"])
      const [output, exitCode] = yield* Effect.all(
        [Stream.mkString(Stream.decodeText(program.stdout)), program.exitCode],
        { concurrency: "unbounded" }
      )

      assert.strictEqual(exitCode, 0)
      assert.include(output, "nightshift")
    }).pipe(Effect.provide(BunServices.layer))
  )

  it("is tested on Bun", () => {
    assert.isDefined(process.versions.bun)
  })
})
