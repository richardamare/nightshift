import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Path from "effect/Path"
import * as Schema from "@/lib/Schema.ts"
import * as DatabaseFile from "../store/databaseFile.ts"
import * as Nightshift from "./nightshift.ts"

/** A word that stands in texts to show whether an answer or the log repeats them. */
const marker = "zanzibar"

/** A server of the test's own, with what a test asks of it. */
const serving = Effect.gen(function* () {
  const path = yield* Path.Path
  const { port, home, env } = yield* Nightshift.settings
  const server = yield* Nightshift.start({ env })
  const send = (request: Nightshift.Request) => Nightshift.send(port, request)
  const post = (at: string, body: unknown) => send(Nightshift.posting(at, body))
  const get = (at: string) => send({ path: at })
  return { port, database: path.join(home, "nightshift.db"), stop: server.stop, send, post, get }
})

const answered = (status: number, body: unknown) => ({ status, body: JSON.stringify(body) })

const notFound = (id: string) => answered(404, { _tag: "RunNotFound", id })

const missing = (section: string) => ({ _tag: "SectionMissing", section })

const empty = (section: string) => ({ _tag: "SectionEmpty", section })

const asRun = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({ createdAt: Schema.String, messages: Schema.Array(Schema.Struct({ savedAt: Schema.String })) })
  )
)

layer(BunServices.layer)("the server over HTTP", (it) => {
  it.effect("keeps a brief and its messages and gives them back", () =>
    Effect.gen(function* () {
      const { post, get } = yield* serving
      const second = "# Goal\r\nPřehled účtů 🧾\r\n# Done when\r\nno final newline"

      assert.deepStrictEqual(yield* get("/runs"), answered(200, []))
      assert.deepStrictEqual(yield* post("/runs", { brief: Nightshift.brief }), answered(201, { id: 1 }))
      assert.deepStrictEqual(yield* post("/runs", { brief: second }), answered(201, { id: 2 }))
      assert.deepStrictEqual(yield* post("/runs/1/messages", { text: "first" }), { status: 201, body: "" })
      assert.deepStrictEqual(yield* post("/runs/1/messages", { text: "  second\n" }), { status: 201, body: "" })

      const shown = yield* get("/runs/1")
      const { createdAt, messages } = yield* asRun(shown.body)
      assert.deepStrictEqual(
        shown,
        answered(200, {
          _tag: "Run",
          id: 1,
          createdAt,
          brief: Nightshift.brief,
          messages: [
            { _tag: "Message", text: "first", savedAt: messages[0]?.savedAt },
            { _tag: "Message", text: "  second\n", savedAt: messages[1]?.savedAt }
          ]
        })
      )
      assert.match(createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)

      const other = yield* asRun((yield* get("/runs/2")).body)
      assert.deepStrictEqual(
        yield* get("/runs"),
        answered(200, [
          { _tag: "RunSummary", id: 2, createdAt: other.createdAt, goal: "Přehled účtů 🧾" },
          { _tag: "RunSummary", id: 1, createdAt, goal: "Export invoices." }
        ])
      )
    })
  )

  it.effect("refuses a brief that lacks a section or its text, and keeps nothing of it", () =>
    Effect.gen(function* () {
      const { post, get } = yield* serving
      for (const [refused, problems] of [
        ["", [missing("Goal"), missing("Done when")]],
        ["# Goal\nExport invoices.", [missing("Done when")]],
        ["# Goal\n# Done when\nThe file opens.", [empty("Goal")]],
        ["# Done when\n<!-- later -->", [missing("Goal"), empty("Done when")]]
      ] as const) {
        assert.deepStrictEqual(
          yield* post("/runs", { brief: refused }),
          answered(422, { _tag: "BriefIncomplete", problems })
        )
      }
      assert.deepStrictEqual(yield* get("/runs"), answered(200, []))
    })
  )

  it.effect("has no run for an unknown id or another spelling of a known one", () =>
    Effect.gen(function* () {
      const { post, get } = yield* serving
      yield* post("/runs", { brief: Nightshift.brief })

      const written = ["2", "0", "01", "1e0", "0x1", "%201", "1%20", "+1", "-1", "1.0", "abc", "9007199254740993"]
      for (const inPath of written) {
        const unknown = notFound(decodeURIComponent(inPath))
        assert.deepStrictEqual(yield* get(`/runs/${inPath}`), unknown, inPath)
        assert.deepStrictEqual(yield* post(`/runs/${inPath}/messages`, { text: "to nobody" }), unknown, inPath)
      }
      assert.include((yield* get("/runs/1")).body, '"messages":[]')
    })
  )

  it.effect("refuses a blank message and keeps nothing of it", () =>
    Effect.gen(function* () {
      const { post, get } = yield* serving
      yield* post("/runs", { brief: Nightshift.brief })

      for (const text of ["", " \r\n\t", "\uFEFF"]) {
        assert.deepStrictEqual(yield* post("/runs/1/messages", { text }), answered(422, { _tag: "MessageBlank" }))
      }
      assert.include((yield* get("/runs/1")).body, '"messages":[]')
    })
  )

  it.effect("refuses a text with a lone surrogate and repeats it nowhere", () =>
    Effect.gen(function* () {
      const { post, get, stop } = yield* serving
      yield* post("/runs", { brief: Nightshift.brief })
      const text = `${Nightshift.brief}\n${marker} \uD800`

      // JSON.stringify writes the surrogate as an escape, so the request itself is plain text.
      assert.deepStrictEqual(yield* post("/runs", { brief: text }), { status: 400, body: "" })
      assert.deepStrictEqual(yield* post("/runs/1/messages", { text }), { status: 400, body: "" })

      assert.include((yield* get("/runs/1")).body, '"messages":[]')
      assert.notInclude((yield* get("/runs")).body, '"id":2')
      const { stdout, stderr } = yield* stop()
      assert.deepStrictEqual({ stdout, stderr }, { stdout: "", stderr: "" })
    })
  )

  it.effect("answers a failure of the store without its reason and logs one line without any text", () =>
    Effect.gen(function* () {
      const { post, get, stop, database } = yield* serving
      yield* post("/runs", { brief: Nightshift.brief })
      yield* DatabaseFile.query(
        database,
        "CREATE TRIGGER stop AFTER INSERT ON events BEGIN SELECT RAISE(FAIL, 'stopped by the test'); END"
      )
      const failed = answered(500, { _tag: "StoreFailed" })

      assert.deepStrictEqual(yield* post("/runs", { brief: `${Nightshift.brief}\n${marker}` }), failed)
      assert.deepStrictEqual(yield* post("/runs/1/messages", { text: marker }), failed)
      yield* DatabaseFile.query(database, "DROP TRIGGER stop")
      yield* DatabaseFile.query(
        database,
        `INSERT INTO events (run_id, kind, text, at) VALUES (1, 'MessageAdded', '${marker}', '${marker}')`
      )
      assert.deepStrictEqual(yield* get("/runs/1"), failed)
      yield* DatabaseFile.query(
        database,
        `INSERT INTO events (run_id, kind, text, at) VALUES (2, 'RunCreated', '${marker}', '${marker}')`
      )
      assert.deepStrictEqual(yield* get("/runs"), failed)

      const { stdout, stderr } = yield* stop()
      assert.strictEqual(stdout, "")
      const lines = stderr.trimEnd().split("\n")
      assert.deepStrictEqual(
        lines.map((line) => line.slice(line.indexOf("level="), line.indexOf(" fiber="))),
        ["level=ERROR", "level=ERROR", "level=ERROR", "level=ERROR"]
      )
      assert.deepStrictEqual(
        lines.map((line) => line.slice(line.indexOf("message="))),
        [
          'message="The store failed." reason="stopped by the test"',
          'message="The store failed." reason="stopped by the test"',
          'message="The store failed." reason="a stored row is not an event"',
          'message="The store failed." reason="a stored row is not an event"'
        ]
      )
      assert.notInclude(lines.join("\n"), marker)
    })
  )

  it.effect("answers only a request that names it by its address and comes from no web page", () =>
    Effect.gen(function* () {
      const { port, send, get } = yield* serving
      const create = Nightshift.posting("/runs", { brief: Nightshift.brief })
      const own = `127.0.0.1:${port}`
      const foreign: ReadonlyArray<Nightshift.Request> = [
        { ...create, headers: { host: "evil.example" } },
        { ...create, headers: { host: `evil.example:${port}` } },
        { ...create, headers: { host: `localhost:${port}` } },
        { ...create, headers: { host: "127.0.0.1" } },
        { ...create, headers: { host: undefined }, version: "1.0" },
        { ...create, headers: { origin: "http://evil.example" } },
        { ...create, headers: { origin: "null" } },
        { ...create, headers: { origin: `http://${own}` } },
        { ...create, headers: { origin: "" } },
        { ...create, headers: { "sec-fetch-site": "cross-site" } },
        { ...create, headers: { "sec-fetch-site": "none" } },
        { method: "OPTIONS", path: "/runs", headers: { origin: "http://evil.example" } },
        { path: "/runs/1", headers: { "sec-fetch-site": "cross-site" } },
        { path: "/nope", headers: { origin: "http://evil.example" } },
        { path: "/nope", headers: { host: "evil.example" } }
      ]

      for (const request of foreign) {
        assert.deepStrictEqual(yield* send(request), { status: 403, body: "" }, JSON.stringify(request))
      }
      assert.deepStrictEqual(yield* get("/runs"), answered(200, []))
      assert.strictEqual((yield* get("/nope")).status, 404)
      assert.strictEqual((yield* send(create)).status, 201)
    })
  )
})
