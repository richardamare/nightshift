/**
 * What is sent of defects that the real program has no way to have on purpose: in the handlers and in the store. The
 * server and the commands run in this process, under the layer that the program sends with.
 */
import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Path from "effect/Path"
import * as Stdio from "effect/Stdio"
import * as Cli from "@/commands/Cli.ts"
import * as FailureLog from "@/failure/FailureLog.ts"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"
import * as Telemetry from "@/telemetry/Telemetry.ts"
import * as Leaks from "../leaks.ts"
import * as Nightshift from "../program/nightshift.ts"
import * as Receiver from "../program/receiver.ts"
import * as Serving from "../server/serving.ts"
import * as DatabaseFile from "../store/databaseFile.ts"

const marker = Leaks.marker

/** A store on a real database whose transactions die, so a save has a defect inside the store. */
const dyingStore = (file: string) =>
  Store.layer.pipe(
    Layer.provide(
      Layer.effect(
        Database.Database,
        Effect.map(Database.Database, (database) =>
          Object.assign(database, { transaction: () => Effect.die(new Error(marker)) })
        )
      )
    ),
    Layer.provide(Database.layer(file))
  )

layer(BunServices.layer)("what is sent of a defect in the server", (it) => {
  it.effect("is its type alone, and its cause is in failures.log once", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const collector = yield* Receiver.collector()
      const devtools = yield* Receiver.devtools
      const home = yield* Nightshift.newFolder
      const database = yield* DatabaseFile.newFile
      const { write } = yield* Nightshift.files
      const brief = yield* write("brief.md", Nightshift.brief)
      const config = (port: number) =>
        ConfigProvider.fromUnknown({
          NIGHTSHIFT_PORT: String(port),
          NIGHTSHIFT_HOME: home,
          NIGHTSHIFT_TRACES_PORT: String(collector.port),
          NIGHTSHIFT_DEVTOOLS_PORT: String(devtools.port)
        })
      const command = (port: number, args: ReadonlyArray<string>) =>
        Cli.run.pipe(
          Effect.provide(Stdio.layerTest({ args: Effect.succeed(args) })),
          Effect.provideService(ConfigProvider.ConfigProvider, config(port)),
          Effect.exit
        )
      // Every store dies its own way: with an error, a string and nothing, and one inside the real store.
      const stores = [
        Serving.broken(new Error(marker)),
        Serving.broken(marker),
        Serving.broken(undefined),
        dyingStore(database)
      ]

      yield* Effect.forEach(stores, (store) =>
        Effect.gen(function* () {
          const port = yield* Serving.serving(store)
          yield* command(port, ["run", "create", brief])
        }).pipe(
          Effect.scoped,
          Effect.provide([Telemetry.layer, FailureLog.layer, Logger.layer([Logger.tracerLogger])]),
          // The server reads only the settings of what it sends and of its data folder.
          Effect.provideService(ConfigProvider.ConfigProvider, config(1024))
        )
      )

      const { spans } = Receiver.read(collector.bodies())
      const sent = [...collector.requests(), ...devtools.requests()]
      assert.isAbove(spans.filter((span) => span.name === "Server.create").length, 3)
      assert.strictEqual(spans.filter((span) => span.name === "Store.create").length, 1)
      assert.isAbove(Leaks.containing(sent, ["A request failed for a reason nobody foresaw."]).length, 0)
      assert.deepStrictEqual(Leaks.containing(sent, yield* Leaks.secrets), [])

      const entries = (yield* fileSystem.readFileString(path.join(home, "failures.log"))).split(/^(?=\d{4}-)/m)
      assert.strictEqual(entries.length, stores.length)
      const traces = Array.dedupe(entries.map((entry) => /  trace ([0-9a-f]{32})\n/.exec(entry)?.[1] ?? ""))
      assert.strictEqual(traces.length, stores.length)
      for (const trace of traces) assert.isTrue(spans.some(({ traceId }) => traceId === trace))
    })
  )
})
