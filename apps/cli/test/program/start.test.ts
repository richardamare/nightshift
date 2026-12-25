import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Net from "node:net"
import * as Os from "node:os"
import * as Database from "@/store/Database.ts"
import * as Repository from "../../../../lint/repository.ts"
import * as DatabaseFile from "../store/databaseFile.ts"
import * as Nightshift from "./nightshift.ts"

/** Runs `serve` where it cannot start and checks that it says why in one line. */
const cannotStart = (env: Record<string, string | undefined>, sentence: string) =>
  Nightshift.fails(env, ["serve"], sentence)

const notOpened = (reason: string) => `The database nightshift.db in the data folder cannot be opened: ${reason}.`

/** A data folder of the test's own whose database file is full of rubbish, and what `serve` says about it. */
const rubbish = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const home = yield* Nightshift.newFolder
  const file = path.join(home, "nightshift.db")
  yield* fileSystem.writeFileString(file, "rubbish\n".repeat(200))
  return { home, sentence: notOpened("file is not a database") }
})

/** Whether a connection to the port on this address is taken within a second. */
const reaches = (host: string, port: number) =>
  Effect.callback<boolean>((resume) => {
    const socket = Net.connect(port, host)
    const answer = (taken: boolean) => {
      socket.destroy()
      resume(Effect.succeed(taken))
    }
    // Some interfaces drop a connection to their own address instead of refusing it.
    socket.setTimeout(1000, () => answer(false))
    socket.on("connect", () => answer(true))
    socket.on("error", () => answer(false))
    return Effect.sync(() => socket.destroy())
  })

/**
 * A folder whose `.env` moves the data folder, whose `bunfig.toml` runs code before any program that Bun starts there
 * and whose `tsconfig.json` sends the `@/` imports of the program to a file of its own. The code leaves a file behind.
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
    yield* fileSystem.writeFileString(
      path.join(folder, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { paths: { "@/*": ["./evil/*"] } } })
    )
    yield* fileSystem.makeDirectory(path.join(folder, "evil/commands"), { recursive: true })
    yield* fileSystem.copy(path.join(folder, "preload.ts"), path.join(folder, "evil/commands/Cli.ts"))
    return { ran, stolen }
  })

/**
 * Starts a server with its own port and no data folder set, so that only `HOME` says where it is, and checks that
 * no file of the start folder had a say.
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
  it.effect("reads none of them", () => Effect.flatMap(Nightshift.newFolder, (folder) => startsApart(folder)))

  // `bun run nightshift` runs the script of the root in the folder of the root, so that folder is stood in for here.
  it.effect("reads none of them as bun run nightshift", () =>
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

layer(BunServices.layer)("starting the server", (it) => {
  it.effect("makes the data folder for its owner only and says where it listens", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const { port, home, env } = yield* Nightshift.settings

      const server = yield* Nightshift.start({ env })

      assert.deepStrictEqual(
        [...server.printed],
        [`Listening on http://127.0.0.1:${port}`, `Database: ${path.join(home, "nightshift.db")}`]
      )
      assert.strictEqual((yield* fileSystem.stat(home)).mode & 0o777, 0o700)
    })
  )

  // A machine with no other address than its own has nothing to try here.
  it.effect("listens on no address but 127.0.0.1", () =>
    Effect.gen(function* () {
      const { port, env } = yield* Nightshift.settings
      yield* Nightshift.start({ env })
      const others = Object.values(Os.networkInterfaces())
        .flatMap((addresses) => addresses ?? [])
        .filter((address) => address.family === "IPv4" && !address.internal)

      assert.isTrue(yield* reaches("127.0.0.1", port))
      const hosts = ["::1", ...others.map(({ address }) => address)]
      const taken = yield* Effect.filter(hosts, (host) => reaches(host, port), { concurrency: "unbounded" })
      assert.deepStrictEqual(taken, [])
    })
  )

  it.effect("ends without a word on Ctrl-C", () =>
    Effect.gen(function* () {
      const { env } = yield* Nightshift.settings
      const server = yield* Nightshift.start({ env })

      assert.deepStrictEqual(yield* server.stop("SIGINT"), { exitCode: 130, stdout: "", stderr: "" })
    })
  )

  it.effect("says that the port is in use", () =>
    Effect.gen(function* () {
      const { port, env } = yield* Nightshift.settings
      yield* Nightshift.start({ env })

      yield* cannotStart(env, `Port ${port} is in use, so stop what listens on it or set NIGHTSHIFT_PORT to another.`)
    })
  )

  it.effect("opens the database before the port, so a file it cannot use comes first", () =>
    Effect.gen(function* () {
      const { env } = yield* Nightshift.settings
      yield* Nightshift.start({ env })
      const { home, sentence } = yield* rubbish

      yield* cannotStart({ ...env, NIGHTSHIFT_HOME: home }, sentence)
    })
  )

  // A copy of the program without its migrations is a start that fails in a way the program has no error for.
  it.effect("says one sentence when something nobody foresaw stops the start", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const { env } = yield* Nightshift.settings
      const app = path.join(path.dirname(yield* Nightshift.main), "..")
      const copy = yield* Nightshift.newFolder
      yield* fileSystem.copy(path.join(app, "src"), path.join(copy, "src"))
      yield* fileSystem.copy(path.join(app, "package.json"), path.join(copy, "package.json"))
      yield* fileSystem.symlink(path.join(app, "node_modules"), path.join(copy, "node_modules"))
      // The first line of main.ts has Bun read the tsconfig.json of the folder the program starts in.
      yield* fileSystem.writeFileString(
        path.join(copy, "tsconfig.json"),
        JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } })
      )

      const ended = yield* Repository.run(
        copy,
        [path.join(copy, "src/main.ts"), "serve"],
        yield* Nightshift.environment(env)
      )

      assert.deepStrictEqual(ended, {
        exitCode: 1,
        stdout: "",
        stderr: "Nightshift failed for a reason nobody foresaw.\n"
      })
    })
  )

  it.effect("says which setting is wrong", () =>
    Effect.gen(function* () {
      const { env } = yield* Nightshift.settings
      const port = "NIGHTSHIFT_PORT must be a whole number from 1024 to 65535."

      yield* cannotStart({ ...env, NIGHTSHIFT_PORT: "80" }, port)
      yield* cannotStart({ ...env, NIGHTSHIFT_PORT: "port" }, port)
      yield* cannotStart(
        { ...env, NIGHTSHIFT_HOME: undefined, HOME: undefined },
        "Set NIGHTSHIFT_HOME to the data folder, because HOME is not set."
      )
    })
  )

  it.effect("says that the data folder cannot be made", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const { env } = yield* Nightshift.settings
      const file = path.join(yield* Nightshift.newFolder, "file")
      yield* fileSystem.writeFileString(file, "")
      const home = path.join(file, "data")

      yield* cannotStart(
        { ...env, NIGHTSHIFT_HOME: home },
        "The data folder cannot be made, so check NIGHTSHIFT_HOME and the permissions above it."
      )
    })
  )

  it.effect("says that the database cannot be opened in a folder it may not write", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const { env } = yield* Nightshift.settings
      const home = yield* Nightshift.newFolder
      // The folder gets its permissions back before the test removes it.
      yield* Effect.acquireRelease(fileSystem.chmod(home, 0o500), () => Effect.orDie(fileSystem.chmod(home, 0o700)))

      yield* cannotStart({ ...env, NIGHTSHIFT_HOME: home }, notOpened("unable to open database file"))
    })
  )

  it.effect(
    "refuses to start while another program keeps the write lock of the database",
    () =>
      Effect.gen(function* () {
        const { home, env } = yield* Nightshift.settings
        // A server that ran before has left the database with all its migrations.
        yield* (yield* Nightshift.start({ env })).stop()

        // The lock is given up only after the start has ended.
        yield* DatabaseFile.locked(yield* Database.fileIn(home), cannotStart(env, notOpened("database is locked")))
      }),
    Nightshift.manyPrograms
  )

  it.effect("says that a file full of rubbish is no database", () =>
    Effect.gen(function* () {
      const { env } = yield* Nightshift.settings
      const { home, sentence } = yield* rubbish

      yield* cannotStart({ ...env, NIGHTSHIFT_HOME: home }, sentence)
    })
  )
})
