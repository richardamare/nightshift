/** The check of disable comments over what the parser cannot read, which the examples of the rules cannot hold. */
import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Repository from "../repository.ts"

layer(BunServices.layer)("the check of disable comments", (it) => {
  it.effect("refuses a file that it cannot parse", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const check = yield* path.fromFileUrl(new URL("../directives.ts", import.meta.url))
      const folder = yield* fileSystem.makeTempDirectoryScoped({ prefix: "nightshift-directives-" })
      yield* Repository.run(folder, ["git", "init", "--quiet"])
      yield* fileSystem.writeFileString(path.join(folder, "broken.ts"), "export const =\n")

      const { stderr, exitCode } = yield* Repository.run(folder, ["bun", check])

      assert.strictEqual(exitCode, 1)
      assert.match(stderr, /^broken\.ts:1: cannot be parsed: /)
    })
  )
})
