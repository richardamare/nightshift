import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as TestClock from "effect/testing/TestClock"
import * as Brief from "@/domain/Brief.ts"
import * as Message from "@/domain/Message.ts"
import * as Run from "@/domain/Run.ts"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"
import * as Schema from "@/lib/Schema.ts"
import * as Recording from "../recording.ts"
import * as DatabaseFile from "./databaseFile.ts"

const accepted = DatabaseFile.accepted("# Goal\nExport invoices.\n# Done when\nThe file opens.")

const { brief } = accepted

const goal = Option.some(Schema.Text.make("Export invoices."))

const message = (text: string) => Message.Text.make(text)

const run = (id: number) => Run.Id.make(id)

/** Does the work with a store on the file and closes the file afterwards. */
const withStore = <A, E, R>(file: string, work: (store: Store.Store["Service"]) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(Store.Store, work).pipe(Effect.provide(DatabaseFile.store(file)))

const rows = (file: string) => DatabaseFile.query(file, "SELECT run_id, kind, text, at, goal FROM events ORDER BY seq")

layer(BunServices.layer)("the store", (it) => {
  it.effect("has no run in an empty database", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* store.list, [])
          assert.deepStrictEqual(yield* Effect.flip(store.show(run(1))), new Run.NotFound({ id: "1" }))
        })
      )
    })
  )

  it.effect("numbers runs from 1 and keeps their messages apart", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          assert.strictEqual(yield* store.create(accepted), run(1))
          assert.strictEqual(yield* store.create(accepted), run(2))
          yield* store.addMessage(run(1), message("for the first"))
          yield* store.addMessage(run(2), message("for the second"))

          const shown = yield* store.show(run(2))
          assert.strictEqual(shown.id, run(2))
          assert.strictEqual(shown.brief, brief)
          assert.deepStrictEqual(
            shown.messages.map(({ text }) => text),
            [message("for the second")]
          )
        })
      )
    })
  )

  it.effect("gives 20 runs created at once 20 ids", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      const ids = yield* withStore(file, (store) =>
        Effect.all(
          Array.makeBy(20, () => store.create(accepted)),
          { concurrency: "unbounded" }
        )
      )

      assert.deepStrictEqual(
        ids.toSorted((first, second) => first - second),
        Array.range(1, 20).map(run)
      )
    })
  )

  it.effect("stores nothing of a message to a run it does not have", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          yield* store.create(accepted)
          const refused = yield* Effect.flip(store.addMessage(run(2), message("to nobody")))
          assert.deepStrictEqual(refused, new Run.NotFound({ id: "2" }))
        })
      )

      assert.strictEqual((yield* rows(file)).length, 1)
    })
  )

  // RAISE(FAIL) keeps the row the statement wrote, so only the rollback of the save takes it away.
  it.effect("leaves nothing of a save that fails after its row was written", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          yield* store.create(accepted)
          yield* DatabaseFile.query(
            file,
            "CREATE TRIGGER stop AFTER INSERT ON events BEGIN SELECT RAISE(FAIL, 'stopped by the test'); END"
          )
          const stopped = new Database.Failed({ reason: "stopped by the test" })

          assert.deepStrictEqual(yield* Effect.flip(store.create(accepted)), stopped)
          assert.deepStrictEqual(yield* Effect.flip(store.addMessage(run(1), message("lost"))), stopped)
        })
      )

      assert.strictEqual((yield* rows(file)).length, 1)
    })
  )

  it.effect("keeps the order of saving when the clock stands or goes back", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          yield* TestClock.setTime(10_000)
          yield* store.create(accepted)
          yield* store.addMessage(run(1), message("first"))
          yield* store.addMessage(run(1), message("second"))
          yield* TestClock.setTime(5_000)
          yield* store.addMessage(run(1), message("third"))
          yield* store.create(accepted)

          const shown = yield* store.show(run(1))
          assert.deepStrictEqual(
            shown.messages.map(({ text, savedAt }) => [text, DateTime.toEpochMillis(savedAt)]),
            [
              [message("first"), 10_000],
              [message("second"), 10_000],
              [message("third"), 5_000]
            ]
          )
          assert.deepStrictEqual(
            (yield* store.list).map(({ id, createdAt }) => [id, DateTime.toEpochMillis(createdAt)]),
            [
              [run(2), 5_000],
              [run(1), 10_000]
            ]
          )
        })
      )

      assert.deepStrictEqual((yield* rows(file)).slice(0, 2), [
        { run_id: 1, kind: "RunCreated", text: brief, at: "1970-01-01T00:00:10.000Z", goal: "Export invoices." },
        { run_id: 1, kind: "MessageAdded", text: "first", at: "1970-01-01T00:00:10.000Z", goal: null }
      ])
    })
  )

  it.effect("has a database that refuses to change or delete a row", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, (store) => store.create(accepted))
      const before = yield* rows(file)

      for (const statement of ["UPDATE events SET text = 'another'", "DELETE FROM events"]) {
        const refused = yield* Effect.flip(DatabaseFile.query(file, statement))
        assert.include(String(refused.reason.cause), "events only grows")
      }
      assert.deepStrictEqual(yield* rows(file), before)
    })
  )

  it.effect("has a database that takes one brief for a run and no other kind of row", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, (store) => store.create(accepted))

      for (const [kind, constraint] of [
        ["RunCreated", "UNIQUE constraint failed: events.run_id"],
        ["RunStopped", "CHECK constraint failed: known_kind"]
      ] as const) {
        const insert = `INSERT INTO events (run_id, kind, text, at) VALUES (1, '${kind}', 'x', 'x')`
        const refused = yield* Effect.flip(DatabaseFile.query(file, insert))
        assert.include(String(refused.reason.cause), constraint)
      }
    })
  )

  it.effect("gives back every byte of a text after the file was closed", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      const text = "\uFEFF# Goal\r\nExportovat \u0000 účty 🧾\r\n# Done when\r\nno final newline"
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          yield* store.create(DatabaseFile.accepted(text))
          yield* store.addMessage(run(1), message(text))
        })
      )

      const shown = yield* withStore(file, (store) => store.show(run(1)))

      assert.strictEqual(shown.brief, Brief.Brief.make(text))
      assert.deepStrictEqual(
        shown.messages.map((saved) => saved.text),
        [message(text)]
      )
    })
  )

  it.effect("reads a stored brief that would not be accepted", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, () => Effect.void)
      yield* DatabaseFile.query(
        file,
        "INSERT INTO events (run_id, kind, text, at) VALUES (1, 'RunCreated', 'no sections', '2026-01-02T03:04:05.000Z')"
      )

      const shown = yield* withStore(file, (store) => store.show(run(1)))

      assert.strictEqual(shown.brief, Brief.Brief.make("no sections"))
    })
  )

  // The brief of the first run is a blob, which is no text, so a list that read it would fail. The statement shows
  // that the list does not even select it.
  it.effect("lists a run by the goal line of its row and reads no brief", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, () => Effect.void)
      const at = "2026-01-02T03:04:05.000Z"
      yield* DatabaseFile.query(
        file,
        `INSERT INTO events (run_id, kind, text, at, goal) VALUES
          (1, 'RunCreated', X'FF', '${at}', 'Export invoices.'),
          (2, 'RunCreated', 'no sections', '${at}', NULL)`
      )
      const { spans, tracer } = Recording.recording()

      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          const listed = yield* store.list.pipe(Effect.withTracer(tracer))
          assert.deepStrictEqual(
            listed.map((summary) => [summary.id, summary.goal]),
            [
              [run(2), Option.none<Schema.Text>()],
              [run(1), goal]
            ]
          )
          assert.deepStrictEqual(
            yield* Effect.flip(store.show(run(1))),
            new Database.Failed({ reason: "a stored row is not an event" })
          )
        })
      )

      const statements = Recording.stringsIn(spans.map(Recording.exported)).filter((found) =>
        found.includes('from "events"')
      )
      assert.strictEqual(statements.length, 1)
      assert.deepStrictEqual(
        statements.filter((statement) => statement.includes('"text"')),
        []
      )
    })
  )

  it.effect("fails with its own error on a row that is not an event", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      yield* withStore(file, () => Effect.void)
      yield* DatabaseFile.query(
        file,
        "INSERT INTO events (run_id, kind, text, at) VALUES (1, 'RunCreated', 'a brief', 'no time')"
      )
      const failed = new Database.Failed({ reason: "a stored row is not an event" })

      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* Effect.flip(store.show(run(1))), failed)
          assert.deepStrictEqual(yield* Effect.flip(store.list), failed)
        })
      )
    })
  )
})
