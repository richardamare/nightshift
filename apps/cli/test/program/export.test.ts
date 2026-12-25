/** What the real program sends, read from what a collector and DevTools in the test are given. */
import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as TestClock from "effect/testing/TestClock"
import * as Package from "../../package.json"
import * as DatabaseFile from "../store/databaseFile.ts"
import * as Leaks from "../leaks.ts"
import * as Nightshift from "./nightshift.ts"
import * as Receiver from "./receiver.ts"

const marker = Leaks.marker

const stopOfTheStore = "CREATE TRIGGER stop AFTER INSERT ON events BEGIN SELECT RAISE(FAIL, 'stopped by the test'); END"

/** A server whose spans go to this collector and, when there is one, to DevTools. */
const serving = (ports: { readonly traces: number; readonly devtools?: number }) =>
  Effect.gen(function* () {
    const { port, home, env } = yield* Nightshift.settings
    const sending = {
      ...env,
      NIGHTSHIFT_TRACES_PORT: String(ports.traces),
      ...(ports.devtools === undefined ? {} : { NIGHTSHIFT_DEVTOOLS_PORT: String(ports.devtools) })
    }
    return { port, home, env: sending, database: (yield* Path.Path).join(home, "nightshift.db") }
  })

/** The names of a span and of every span above it, from the top. */
const above = (spans: ReadonlyArray<Receiver.Span>, span: Receiver.Span): ReadonlyArray<string> => {
  const parent = spans.find(({ spanId }) => spanId === span.parentSpanId)
  return [...(parent === undefined ? [] : above(spans, parent)), span.name]
}

const reasonsIn = (spans: ReadonlyArray<Receiver.Span>) =>
  spans
    .flatMap(({ events }) => events)
    .flatMap(({ name, attributes }) => {
      const { reason } = Receiver.valuesOf(attributes)
      return reason === undefined ? [] : [[name, reason]]
    })

layer(BunServices.layer)("what the program sends", (it) => {
  it.effect(
    "is one trace of one command, from the command over HTTP to the statements of the database",
    () =>
      Effect.gen(function* () {
        const collector = yield* Receiver.collector()
        const { env, database } = yield* serving({ traces: collector.port })
        const { write } = yield* Nightshift.files
        const brief = yield* write("brief.md", Nightshift.brief)
        const server = yield* Nightshift.start({ env })

        assert.deepStrictEqual(yield* Nightshift.run(env, ["run", "create", brief]), Nightshift.printed("1\n"))
        yield* DatabaseFile.query(database, stopOfTheStore)
        yield* Nightshift.fails(
          env,
          ["run", "create", brief],
          `The server could not read or write its database, so look at what "nightshift serve" printed.`
        )
        yield* server.stop("SIGINT")

        const { resources, spans } = Receiver.read(collector.bodies())
        const roots = spans.filter((span) => span.name === "Cli.create")
        assert.strictEqual(roots.length, 2)
        const operations = [
          "Cli.create",
          "Client.create",
          "POST /runs",
          "POST",
          "Server.create",
          "Store.create",
          "sql.transaction",
          "sqlite"
        ]
        const [kept] = roots
        const statements = spans.filter((span) => span.traceId === kept?.traceId && span.name === "sqlite")
        assert.isAbove(statements.length, 0)
        for (const statement of statements) assert.deepStrictEqual(above(spans, statement), operations)

        assert.deepStrictEqual(reasonsIn(spans), [["The store failed.", "stopped by the test"]])
        const logged = spans.find((span) => span.events.some(({ name }) => name === "The store failed."))
        assert.strictEqual(logged?.name, "Server.create")

        assert.deepStrictEqual(
          Array.dedupeWith(resources, (one, other) => JSON.stringify(one) === JSON.stringify(other)),
          [
            {
              "telemetry.sdk.name": "effect",
              "telemetry.sdk.language": "nodejs",
              "telemetry.sdk.version": "4.2.2",
              "service.name": "nightshift",
              "service.version": Package.version
            }
          ]
        )
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "holds no text, path or name, whatever fails",
    () =>
      Effect.gen(function* () {
        const collector = yield* Receiver.collector()
        const devtools = yield* Receiver.devtools
        const { port, home, env, database } = yield* serving({ traces: collector.port, devtools: devtools.port })
        const { folder, write } = yield* Nightshift.files
        const path = yield* Path.Path
        const fileSystem = yield* FileSystem.FileSystem
        const hidden = path.join(folder, marker)
        yield* fileSystem.makeDirectory(hidden)
        const brief = yield* write(`${marker}/brief.md`, `# Goal\n${marker}\n# Done when\n${marker}`)
        const refused = yield* write(`${marker}/refused.md`, `# Goal\n${marker}`)
        const exploding = yield* write(`${marker}/exploding.md`, `# Goal\n${marker} explode\n# Done when\nx`)
        // The server is started with a defect in the check of a brief, which the real one has no way to have on purpose.
        const preload = yield* write("defect.mjs", Leaks.defectInTheCheckOfABrief)
        const server = yield* Nightshift.start({
          env,
          command: ["bun", "--no-env-file", "--config=/dev/null", "--preload", preload, yield* Nightshift.main, "serve"]
        })

        yield* Nightshift.run(env, ["run", "create", brief])
        // Refused brief, a file that is not there, unknown run and a text where the id belongs.
        yield* Nightshift.run(env, ["run", "create", refused])
        yield* Nightshift.run(env, ["run", "create", path.join(hidden, "missing.md")])
        yield* Nightshift.run(env, ["run", "show", "2"])
        yield* Nightshift.run(env, ["run", "message", marker])
        // A defect of a command, whose output cannot be written, and one of the server while it checks a brief.
        yield* Nightshift.inShell(env, `"$@" 1</dev/null`, ["run", "show", "1"])
        yield* Nightshift.run(env, ["run", "create", exploding])

        const statuses = yield* Effect.forEach(
          [
            { path: `/${marker}?${marker}=${marker}` },
            { path: `/runs/${marker}%20text?q=${marker}` },
            { path: "/runs", headers: { host: `${marker}:1` } },
            { path: "/runs", headers: { "user-agent": marker, "x-note": marker } },
            { path: "/runs", method: marker.toUpperCase() },
            { path: "/runs", method: "PROPFIND", headers: { origin: marker } }
          ],
          (request) => Effect.map(Nightshift.send(port, request), ({ status }) => status)
        )
        assert.deepStrictEqual(statuses, [404, 404, 403, 200, 501, 403])

        yield* DatabaseFile.query(database, stopOfTheStore)
        yield* Nightshift.run(env, ["run", "message", "1", marker])
        yield* server.stop("SIGTERM")

        const { spans } = Receiver.read(collector.bodies())
        // The server sends what it holds when it is stopped, so the span of its last request is there.
        assert.isTrue(spans.some((span) => span.name === "Server.addMessage"))
        const sent = [...collector.requests(), ...devtools.requests()]
        // The search finds what is there: a statement and the types of the failures, in both of what is received.
        for (const received of [collector.requests(), devtools.requests()]) {
          for (const found of [`insert into \\"events\\"`, "Unforeseen", "RunNotFound", "stopped by the test"]) {
            assert.isAbove(Leaks.containing(received, [found]).length, 0, found)
          }
        }
        assert.isAbove(spans.filter((span) => span.name === "Brief.accept").length, 2)
        assert.deepStrictEqual(Leaks.containing(sent, yield* Leaks.secrets), [])

        // The cause that was not sent is kept, once, under the id of the trace that was sent.
        const entries = yield* Leaks.failures(home)
        const ofTheCheck = entries.filter(({ text }) => text.includes("the check of a brief"))
        assert.strictEqual(entries.length, 2)
        assert.strictEqual(ofTheCheck.length, 1)
        const traces = new Set(spans.map(({ traceId }) => traceId))
        for (const { trace } of entries) assert.isTrue(traces.has(trace))
        assert.include(ofTheCheck[0]?.text ?? "", marker)
        assert.strictEqual((yield* fileSystem.stat(path.join(home, "failures.log"))).mode & 0o777, 0o600)
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "has settings whose wrong value is said by a command and not by its help",
    () =>
      Effect.gen(function* () {
        const { env } = yield* Nightshift.settings
        for (const setting of ["NIGHTSHIFT_TRACES_PORT", "NIGHTSHIFT_DEVTOOLS_PORT"]) {
          const wrong = { ...env, [setting]: "http://example.com:4318" }
          yield* Nightshift.fails(wrong, ["run", "list"], `${setting} must be a whole number from 1024 to 65535.`)
          const help = yield* Nightshift.run(wrong, ["run", "list", "--help"])
          assert.deepStrictEqual([help.exitCode, help.stderr], [0, ""])
        }
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "is not changed by the resource or the proxy that the environment names",
    () =>
      Effect.gen(function* () {
        const collector = yield* Receiver.collector()
        const devtools = yield* Receiver.devtools
        const proxy = yield* Receiver.collector()
        const { env } = yield* serving({ traces: collector.port, devtools: devtools.port })
        const through = `http://127.0.0.1:${proxy.port}`
        const hostile = {
          ...env,
          OTEL_RESOURCE_ATTRIBUTES: `host.name=${marker},service.name=${marker}`,
          OTEL_SERVICE_NAME: marker,
          HTTP_PROXY: through,
          http_proxy: through,
          ALL_PROXY: through,
          NO_PROXY: undefined,
          no_proxy: undefined
        }
        // No server runs, so the command ends in an error, whose span is sent.
        yield* Nightshift.run(hostile, ["run", "list"])

        const { resources, spans } = Receiver.read(collector.bodies())
        assert.isAbove(spans.length, 0)
        assert.isAbove(devtools.requests().length, 0)
        assert.deepStrictEqual(Leaks.containing([...collector.requests(), ...devtools.requests()], [marker]), [])
        assert.strictEqual(resources[0]?.["service.name"], "nightshift")
        assert.deepStrictEqual(proxy.requests(), [])
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "changes nothing a command says or how it ends when nothing takes it, and is tried once",
    () =>
      Effect.gen(function* () {
        const hanging = yield* Receiver.collector("never")
        const refusing = yield* Receiver.collector(503)
        const { env } = yield* Nightshift.settings
        yield* Nightshift.start({ env })
        const nobody = yield* Nightshift.freePort
        for (const [port, requests] of [
          [nobody, () => 0],
          [hanging.port, () => hanging.requests().length],
          [refusing.port, () => refusing.requests().length]
        ] as const) {
          const sending = { ...env, NIGHTSHIFT_TRACES_PORT: String(port) }
          const [took, ended] = yield* Effect.timed(Nightshift.run(sending, ["run", "list"])).pipe(TestClock.withLive)
          assert.deepStrictEqual(ended, Nightshift.printed("No runs yet.\n"))
          assert.isAtMost(requests(), 1)
          // The end waits 300 ms for a send. The rest is what a busy computer needs to run a command.
          assert.isBelow(Duration.toMillis(took), 2500)
        }
        assert.strictEqual(hanging.requests().length, 1)
        assert.strictEqual(refusing.requests().length, 1)
        const unwatched = { ...env, NIGHTSHIFT_DEVTOOLS_PORT: String(nobody) }
        assert.deepStrictEqual(yield* Nightshift.run(unwatched, ["run", "list"]), Nightshift.printed("No runs yet.\n"))
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "is one request from a server that is answered 503, which prints nothing about it",
    () =>
      Effect.gen(function* () {
        const collector = yield* Receiver.collector(503)
        const { env } = yield* serving({ traces: collector.port })
        const server = yield* Nightshift.start({ env })
        yield* Effect.sync(() => collector.requests().length).pipe(
          Effect.filterOrFail((count) => count > 0),
          Effect.eventually,
          TestClock.withLive
        )
        // Longer than the second after which Effect's exporter tries again.
        yield* TestClock.withLive(Effect.sleep("2500 millis"))

        assert.strictEqual(collector.requests().length, 1)
        assert.deepStrictEqual(yield* server.stop("SIGINT"), { exitCode: 130, stdout: "", stderr: "" })
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "holds of a database that cannot be used SQLite's words, which name no path",
    () =>
      Effect.gen(function* () {
        const collector = yield* Receiver.collector()
        const fileSystem = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const create = Nightshift.posting("/runs", { brief: Nightshift.brief })

        // Another program holds the lock, and then it drops the table.
        const { port, env, database } = yield* serving({ traces: collector.port })
        const server = yield* Nightshift.start({ env })
        yield* DatabaseFile.locked(database, Nightshift.send(port, create))
        yield* DatabaseFile.query(database, "DROP TABLE events")
        yield* Nightshift.send(port, create)
        yield* server.stop("SIGINT")

        // A server that cannot open its database says why to the person, and sends the type of the error alone.
        const garbage = yield* serving({ traces: collector.port })
        yield* fileSystem.makeDirectory(garbage.home)
        yield* fileSystem.writeFileString(garbage.database, "garbage ".repeat(4000))
        const closed = yield* serving({ traces: collector.port })
        yield* fileSystem.makeDirectory(closed.home, { mode: 0o500 })
        for (const [settings, reason] of [
          [garbage, "file is not a database"],
          [closed, "unable to open database file"]
        ] as const) {
          yield* Nightshift.fails(
            settings.env,
            ["serve"],
            `The database nightshift.db in the data folder cannot be opened: ${reason}.`
          )
        }

        const { spans } = Receiver.read(collector.bodies())
        assert.deepStrictEqual(reasonsIn(spans), [
          ["The store failed.", "database is locked"],
          ["The store failed.", "no such table: events"]
        ])
        const unopened = collector.requests().filter((request) => request.includes("DatabaseNotOpened"))
        assert.strictEqual(unopened.length, 2)
        assert.deepStrictEqual(Leaks.containing(unopened, ["not a database", "unable to open"]), [])
        assert.deepStrictEqual(
          Leaks.containing(collector.requests(), [path.dirname(database), path.dirname(garbage.home)]),
          []
        )
      }),
    Nightshift.manyPrograms
  )
})
