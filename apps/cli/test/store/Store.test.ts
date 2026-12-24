import * as BunServices from "@effect/platform-bun/BunServices"
import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as SqlClient from "effect/sql/SqlClient"
import * as TestClock from "effect/testing/TestClock"
import * as Brief from "../../src/domain/Brief.ts"
import * as Message from "../../src/domain/Message.ts"
import * as RunId from "../../src/domain/RunId.ts"
import type * as Text from "../../src/domain/Text.ts"
import * as Store from "../../src/store/Store.ts"
import * as Database from "./database.ts"

const brief = Brief.Brief.make("# Goal\nExport invoices.\n# Done when\nThe file opens.")

const message = (text: string) => Message.MessageText.make(text)

const run = (id: number) => RunId.RunId.make(id)

/** Does the work with a store on the file and closes the file afterwards. */
const withStore = <A, E, R>(file: string, work: (store: Store.Store["Service"]) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(Store.Store, work).pipe(Effect.provide(Store.layer(file)))

const rows = (file: string) => Database.query(file, "SELECT run_id, kind, text, at FROM events ORDER BY seq")

layer(BunServices.layer)("the store", (it) => {
  it.effect("has no run in an empty database", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* store.list, [])
          assert.deepStrictEqual(yield* Effect.flip(store.show(run(1))), new RunId.RunNotFound())
        })
      )
    })
  )

  it.effect("numbers runs from 1 and keeps their messages apart", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          assert.strictEqual(yield* store.create(brief), run(1))
          assert.strictEqual(yield* store.create(brief), run(2))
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
      const file = yield* Database.newFile
      const ids = yield* withStore(file, (store) =>
        Effect.all(
          Array.makeBy(20, () => store.create(brief)),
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
      const file = yield* Database.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          yield* store.create(brief)
          const refused = yield* Effect.flip(store.addMessage(run(2), message("to nobody")))
          assert.deepStrictEqual(refused, new RunId.RunNotFound())
        })
      )

      assert.strictEqual((yield* rows(file)).length, 1)
    })
  )

  // RAISE(FAIL) keeps the row the statement wrote, so only the rollback of the save takes it away.
  it.effect("leaves nothing of a save that fails after its row was written", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          yield* store.create(brief)
          yield* Database.query(
            file,
            "CREATE TRIGGER stop AFTER INSERT ON events BEGIN SELECT RAISE(FAIL, 'stopped by the test'); END"
          )
          const stopped = new Store.StoreFailed({ reason: "stopped by the test" })

          assert.deepStrictEqual(yield* Effect.flip(store.create(brief)), stopped)
          assert.deepStrictEqual(yield* Effect.flip(store.addMessage(run(1), message("lost"))), stopped)
        })
      )

      assert.strictEqual((yield* rows(file)).length, 1)
    })
  )

  it.effect("keeps the order of saving when the clock stands or goes back", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          yield* TestClock.setTime(10_000)
          yield* store.create(brief)
          yield* store.addMessage(run(1), message("first"))
          yield* store.addMessage(run(1), message("second"))
          yield* TestClock.setTime(5_000)
          yield* store.addMessage(run(1), message("third"))
          yield* store.create(brief)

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

      assert.deepStrictEqual((yield* rows(file))[0], {
        run_id: 1,
        kind: "run_created",
        text: brief,
        at: "1970-01-01T00:00:10.000Z"
      })
    })
  )

  it.effect("has a database that refuses to change or delete a row", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, (store) => store.create(brief))
      const before = yield* rows(file)

      for (const statement of ["UPDATE events SET text = 'another'", "DELETE FROM events"]) {
        const refused = yield* Effect.flip(Database.query(file, statement))
        assert.include(String(refused.reason.cause), "events only grows")
      }
      assert.deepStrictEqual(yield* rows(file), before)
    })
  )

  it.effect("has a database that takes one brief for a run and no other kind of row", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, (store) => store.create(brief))

      for (const [kind, constraint] of [
        ["run_created", "UNIQUE constraint failed: events.run_id"],
        ["run_stopped", "CHECK constraint failed: known_kind"]
      ] as const) {
        const insert = `INSERT INTO events (run_id, kind, text, at) VALUES (1, '${kind}', 'x', 'x')`
        const refused = yield* Effect.flip(Database.query(file, insert))
        assert.include(String(refused.reason.cause), constraint)
      }
    })
  )

  it.effect("opens its connection so that a commit is on the disk", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      const settings = yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        return [...(yield* sql.unsafe("PRAGMA synchronous")), ...(yield* sql.unsafe("PRAGMA fullfsync"))]
      }).pipe(
        Effect.provide(
          Layer.effect(Store.Store, Store.make).pipe(Layer.provideMerge(SqliteClient.layer({ filename: file })))
        )
      )

      // 2 is FULL.
      assert.deepStrictEqual(settings, [{ synchronous: 2 }, { fullfsync: 1 }])
    })
  )

  it.effect("gives back every byte of a text after the file was closed", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      const text = "\uFEFF# Goal\r\nExportovat \u0000 účty 🧾\r\n# Done when\r\nno final newline"
      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          yield* store.create(Brief.Brief.make(text))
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

  it.effect("applies each migration once, however often the file is opened", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, (store) => store.create(brief))
      yield* withStore(file, (store) => store.create(brief))

      const applied = yield* Database.query(file, "SELECT name FROM __drizzle_migrations")
      assert.strictEqual(applied.length, 2)
    })
  )

  it.effect("reads a stored brief that would not be accepted", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, () => Effect.void)
      yield* Database.query(
        file,
        "INSERT INTO events (run_id, kind, text, at) VALUES (1, 'run_created', 'no sections', '2026-01-02T03:04:05.000Z')"
      )

      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          assert.strictEqual((yield* store.show(run(1))).brief, Brief.Brief.make("no sections"))
          const [listed] = yield* store.list
          assert.deepStrictEqual(listed?.goal, Option.none<Text.Text>())
        })
      )
    })
  )

  it.effect("fails with its own error on a row that is not an event", () =>
    Effect.gen(function* () {
      const file = yield* Database.newFile
      yield* withStore(file, () => Effect.void)
      yield* Database.query(
        file,
        "INSERT INTO events (run_id, kind, text, at) VALUES (1, 'run_created', 'a brief', 'no time')"
      )
      const failed = new Store.StoreFailed({ reason: "a stored row is not an event" })

      yield* withStore(file, (store) =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* Effect.flip(store.show(run(1))), failed)
          assert.deepStrictEqual(yield* Effect.flip(store.list), failed)
        })
      )
    })
  )

  it.effect("fails with its own error on a file that is no database", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const file = yield* Database.newFile
      yield* fileSystem.writeFileString(file, "not a database\n".repeat(100))

      const failed = yield* Effect.flip(withStore(file, () => Effect.void))

      assert.deepStrictEqual(failed, new Store.StoreFailed({ reason: "file is not a database" }))
    })
  )
})
