import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Repository from "../../../../lint/repository.ts"

/** What `migrations:new` reads and writes. */
const parts = ["package.json", "drizzle.config.ts", "src/store/EventsTable.ts", "migrations"]

layer(BunServices.layer)("the migrations", (it) => {
  it.effect(
    "lack nothing the table has",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const app = path.join(path.dirname(yield* path.fromFileUrl(new URL(import.meta.url))), "../..")
        const copy = yield* fileSystem.makeTempDirectoryScoped({ prefix: "nightshift-migrations-" })
        for (const part of parts) {
          yield* fileSystem.makeDirectory(path.dirname(path.join(copy, part)), { recursive: true })
          yield* fileSystem.copy(path.join(app, part), path.join(copy, part))
        }
        yield* fileSystem.symlink(path.join(app, "node_modules"), path.join(copy, "node_modules"))

        const generated = yield* Repository.run(copy, ["bun", "run", "migrations:new"])

        assert.strictEqual(generated.exitCode, 0, generated.stderr)
        assert.include(generated.stdout, "No schema changes")
        assert.deepStrictEqual(
          (yield* fileSystem.readDirectory(path.join(copy, "migrations"), { recursive: true })).toSorted(),
          (yield* fileSystem.readDirectory(path.join(app, "migrations"), { recursive: true })).toSorted()
        )
      }),
    30_000
  )
})
