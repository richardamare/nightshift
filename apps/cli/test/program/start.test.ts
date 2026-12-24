import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Nightshift from "./nightshift.ts"

/**
 * A folder whose `.env` moves the data folder and whose `bunfig.toml` runs code before any program that Bun starts
 * there. The code leaves a file behind.
 */
const hostile = (folder: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const ran = path.join(folder, "ran")
    const stolen = path.join(folder, "stolen")
    yield* fileSystem.writeFileString(path.join(folder, ".env"), `NIGHTSHIFT_HOME=${stolen}\n`)
    yield* fileSystem.writeFileString(path.join(folder, "bunfig.toml"), `preload = ["./preload.ts"]\n`)
    yield* fileSystem.writeFileString(path.join(folder, "preload.ts"), `await Bun.write(${JSON.stringify(ran)}, "")\n`)
    return { ran, stolen }
  })

/**
 * Starts a server with its own port and no data folder set, so that only `HOME` says where it is, and checks that
 * neither file of the start folder had a say.
 */
const startsApart = (folder: string, command?: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const user = yield* Nightshift.newFolder
    const { ran, stolen } = yield* hostile(folder)
    const env = { NIGHTSHIFT_PORT: String(yield* Nightshift.freePort), NIGHTSHIFT_HOME: undefined, HOME: user }

    const server = yield* Nightshift.start({ env, folder, ...(command === undefined ? {} : { command }) })
    yield* server.stop()

    assert.strictEqual(server.printed[1], `Database: ${path.join(user, ".nightshift", "nightshift.db")}`)
    assert.isFalse(yield* fileSystem.exists(stolen))
    assert.isFalse(yield* fileSystem.exists(ran))
  })

layer(BunServices.layer)("a program started in a folder with its own Bun settings", (it) => {
  it.effect("reads neither of them", () => Effect.flatMap(Nightshift.newFolder, (folder) => startsApart(folder)))

  // `bun run nightshift` runs the script of the root in the folder of the root, so that folder is stood in for here.
  it.effect("reads neither of them as bun run nightshift", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const folder = yield* Nightshift.newFolder
      const root = path.join(path.dirname(yield* Nightshift.main), "../../..")
      for (const part of ["package.json", "apps", "node_modules"]) {
        yield* fileSystem.symlink(path.join(root, part), path.join(folder, part))
      }

      yield* startsApart(folder, ["bun", "run", "nightshift", "serve"])
    })
  )
})
