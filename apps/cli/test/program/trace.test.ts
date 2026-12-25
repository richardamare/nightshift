import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as HttpClient from "effect/http/HttpClient"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as PlatformError from "effect/PlatformError"
import * as Sink from "effect/Sink"
import * as Stdio from "effect/Stdio"
import * as Stream from "effect/Stream"
import * as TestConsole from "effect/testing/TestConsole"
import type * as Tracer from "effect/Tracer"
import * as Client from "@/client/Client.ts"
import * as Cli from "@/commands/Cli.ts"
import * as Input from "@/commands/Input.ts"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import * as Server from "@/server/Server.ts"
import * as Recording from "../recording.ts"
import * as Serving from "../server/serving.ts"
import * as DatabaseFile from "../store/databaseFile.ts"
import * as Nightshift from "./nightshift.ts"

/** A word that is in every brief and message here and in the path of every file that a command is given. */
const marker = "zanzibar"

/**
 * Runs the program in this process against the server on the port, with these parts of its standard streams. Its data
 * folder, where the causes of its defects go, is the one given.
 */
const nightshift = (port: number, home: string, args: ReadonlyArray<string>, streams: Partial<Stdio.Stdio> = {}) =>
  Cli.run.pipe(
    Effect.provide(Stdio.layerTest({ args: Effect.succeed(args), ...streams })),
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromUnknown({ NIGHTSHIFT_PORT: String(port), NIGHTSHIFT_HOME: home })
    ),
    Effect.exit,
    Effect.asVoid
  )

/** The names of the span and of every span above it, from the top. */
const above = (spans: ReadonlyArray<Tracer.NativeSpan>, span: Tracer.AnySpan): ReadonlyArray<string> => {
  const found = spans.find(({ spanId }) => spanId === span.spanId)
  if (found === undefined) return []
  return [...Option.match(found.parent, { onNone: () => [], onSome: (parent) => above(spans, parent) }), found.name]
}

layer(BunServices.layer)("the traces of the commands", (it) => {
  it.effect("make one trace of each command and hold no word of a text or a path", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const { spans, tracer, attributesOf } = Recording.recording()
      const logs: Array<unknown> = []
      const logger = Logger.make((entry) => {
        logs.push([entry.message, entry.cause])
      })

      const folder = path.join(yield* Nightshift.newFolder, marker)
      yield* fileSystem.makeDirectory(folder)
      const brief = `# Goal\n${marker}\n# Done when\n${marker}`
      const refused = `# Goal\n${marker}`
      const file = path.join(folder, "brief.md")
      const lacking = path.join(folder, "lacking.md")
      yield* fileSystem.writeFileString(file, brief)
      yield* fileSystem.writeFileString(lacking, refused)
      const database = yield* DatabaseFile.newFile
      const home = yield* Nightshift.newFolder

      yield* Effect.gen(function* () {
        const port = yield* Nightshift.freePort
        yield* Layer.build(Server.layer(port, database))
        yield* nightshift(port, home, ["run", "create", file])
        yield* nightshift(port, home, ["run", "message", "1", marker])
        yield* nightshift(port, home, ["run", "show", "1"])
        yield* nightshift(port, home, ["run", "list"])

        // Every way of failing: a refused brief, a file that cannot be read, a text that cannot be kept, a text that
        // lacks its id, a defect of a command while it reads and while it writes, a failed write, a defect inside each
        // request of the client and, on a server of its own, a defect of each handler.
        yield* nightshift(port, home, ["run", "create", lacking])
        yield* nightshift(port, home, ["run", "create", path.join(folder, "missing.md")])
        yield* nightshift(port, home, ["run", "message", "1", `${marker}\uD800`])
        // A text without its id stands where the id belongs.
        yield* nightshift(port, home, ["run", "message", marker])
        yield* nightshift(port, home, ["run", "message", "1", "--file", "-"], { stdin: Stream.die(new Error(marker)) })
        yield* nightshift(port, home, ["run", "show", "1"], { stdout: () => Sink.die(new Error(marker)) })
        // A write that fails for another reason than a reader that stopped, here for a full disk.
        const full = PlatformError.systemError({
          _tag: "Unknown",
          module: "Stdio",
          method: "stdout",
          cause: Object.assign(new Error(marker), { code: "ENOSPC" })
        })
        yield* nightshift(port, home, ["run", "show", "1"], { stdout: () => Sink.fail(full) })
        // The client names the span of a request with this function, inside the request.
        for (const args of [
          ["run", "create", file],
          ["run", "message", "1", marker],
          ["run", "show", "1"],
          ["run", "list"]
        ]) {
          yield* nightshift(port, home, args).pipe(
            Effect.provideService(HttpClient.SpanNameGenerator, () => {
              throw new Error(marker)
            })
          )
        }

        const broken = yield* Serving.serving(Serving.broken(new Error(marker)))
        yield* nightshift(broken, home, ["run", "create", file])
        yield* nightshift(broken, home, ["run", "message", "1", marker])
        yield* nightshift(broken, home, ["run", "show", "1"])
        yield* nightshift(broken, home, ["run", "list"])
      }).pipe(Effect.scoped, Effect.withTracer(tracer), Effect.provide(Logger.layer([logger, Logger.tracerLogger])))

      // The first four commands, each one trace from the command over HTTP to the statements in the database.
      const commands = [
        ["Cli.create", "Client.create", "Server.create", "Store.create"],
        ["Cli.message", "Client.addMessage", "Server.addMessage", "Store.addMessage"],
        ["Cli.show", "Client.show", "Server.show", "Store.show"],
        ["Cli.list", "Client.list", "Server.list", "Store.list"]
      ]
      for (const operations of commands) {
        const root = spans.find((span) => span.name === operations[0])
        const statements = spans
          .filter((span) => span.traceId === root?.traceId && span.name === "sqlite")
          .map((span) => above(spans, span))
        assert.isAbove(statements.length, 0, operations[0])
        for (const names of statements) {
          assert.strictEqual(names[0], operations[0])
          assert.deepStrictEqual(
            names.filter((name) => operations.includes(name)),
            operations
          )
        }
      }
      // The brief that was kept, the refused one and the one that met the broken store.
      assert.strictEqual(spans.filter((span) => span.name === "Brief.accept").length, 3)

      for (const operation of ["Cli.create", "Client.create"]) {
        assert.deepStrictEqual(attributesOf(operation).slice(0, 2), [
          { byteSize: Buffer.byteLength(brief), runId: 1 },
          { byteSize: Buffer.byteLength(refused), sections: ["Done when"] }
        ])
      }
      assert.deepStrictEqual(attributesOf("Cli.message")[0], { runId: 1, byteSize: Buffer.byteLength(marker) })
      assert.deepStrictEqual(attributesOf("Client.addMessage")[0], { runId: 1, byteSize: Buffer.byteLength(marker) })
      assert.deepStrictEqual(attributesOf("Cli.show")[0], { runId: 1, messageCount: 1 })
      assert.deepStrictEqual(attributesOf("Client.show")[0], { runId: 1, messageCount: 1 })

      // What the commands said shows that each way of failing was taken.
      const foreign = new Client.WrongAnswer().message
      assert.deepStrictEqual(yield* TestConsole.errorLines, [
        `The brief has no "Done when" section. Put "# Done when" alone on its own line, with the text under it.`,
        new Input.Unreadable().message,
        new Input.NotUtf8().message,
        `That is not the id of a run, so look for it with "nightshift run list".`,
        // The two defects of a command, the failed write, then the four defects of the client.
        ...Array.makeBy(7, () => new Unforeseen.Unforeseen().message),
        foreign,
        foreign,
        foreign,
        foreign
      ])

      // Effect's span of a request keeps the request in the error that ends it, which an exporter does not take.
      const strings = Recording.stringsIn([spans.map(Recording.exported), logs])
      // The statements are there, so the search reaches into the spans.
      assert.isTrue(strings.some((found) => found.includes('insert into "events"')))
      assert.deepStrictEqual(
        strings.filter((found) => found.includes(marker)),
        []
      )
    })
  )
})
