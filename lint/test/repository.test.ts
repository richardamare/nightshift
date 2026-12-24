/** The programs that the check of disable comments and the test of the rules start. */
import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Repository from "../repository.ts"

/** What Git exports to a hook or to a `git rebase -x` command to name the repository it works on. */
const repositoryVariables = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]

/** Sets an environment variable of this process until the scope closes. */
const setVariable = (name: string, value: string) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const previous = process.env[name]
      process.env[name] = value
      return previous
    }),
    (previous) =>
      Effect.sync(() => {
        if (previous === undefined) delete process.env[name]
        else process.env[name] = previous
      })
  )

layer(BunServices.layer)("a program started in a folder", (it) => {
  it.effect("does not take the repository from Git's environment variables", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const folder = yield* fileSystem.makeTempDirectoryScoped({ prefix: "nightshift-run-" })
      for (const name of repositoryVariables) yield* setVariable(name, `${folder}/elsewhere`)

      const { stdout } = yield* Repository.run(folder, ["env"])

      const names = stdout.split("\n").map((line) => line.slice(0, line.indexOf("=")))
      assert.include(names, "PATH")
      assert.deepStrictEqual(
        names.filter((name) => repositoryVariables.includes(name)),
        []
      )
    })
  )
})
