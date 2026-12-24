import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Drizzle from "drizzle-orm"
import * as Cause from "effect/Cause"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import type * as Tracer from "effect/Tracer"
import * as Brief from "@/domain/Brief.ts"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"
import * as Recording from "../recording.ts"
import * as DatabaseFile from "./databaseFile.ts"

/** Opens the database in the file and closes it again. */
const open = (file: string) => Database.Database.pipe(Effect.provide(Database.layer(file)))

/**
 * What an exporter takes from the spans: their names, attributes and events, and of a failure its name, message and
 * stack. The fields of an error stay behind.
 */
const exported = (spans: ReadonlyArray<Tracer.NativeSpan>) =>
  spans.map((span) => {
    const exit = Recording.exitOf(span)
    const failures = Exit.isFailure(exit) ? Cause.prettyErrors(exit.cause, { includeCauseInStack: true }) : []
    const taken = failures.map(({ name, message, stack }) => [name, message, stack])
    return [span.name, [...span.attributes], span.events, taken]
  })

/** Fails the work inside a span and gives its error, with every string an exporter would take that names the path. */
const failingAt = <A, E, R>(path: string, work: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { spans, tracer } = Recording.recording()
    const error = yield* work.pipe(Effect.withSpan("caller"), Effect.withTracer(tracer), Effect.flip)
    const strings = Recording.stringsIn(exported(spans))
    // The name of the error is there, so the search reaches into the failure of the span.
    assert.isTrue(strings.some((found) => found.includes("caller")))
    return { error, named: strings.filter((found) => found.includes(path)), strings }
  })

layer(BunServices.layer)("the database file", (it) => {
  it.effect("says which data folder cannot be made, and only in its sentence", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const file = yield* DatabaseFile.newFile
      yield* fileSystem.writeFileString(file, "")
      const folder = path.join(file, "data")

      const { error, named, strings } = yield* failingAt(folder, Database.fileIn(folder))

      assert.deepStrictEqual(error, new Database.FolderNotMade({ folder }))
      assert.strictEqual(
        error.sentence,
        `The data folder ${folder} cannot be made, so check NIGHTSHIFT_HOME and the permissions above it.`
      )
      assert.strictEqual(error.message, "")
      assert.isTrue(strings.includes("Database.fileIn"))
      assert.isTrue(strings.includes("DataFolderNotMade"))
      assert.deepStrictEqual(named, [])
    })
  )

  it.effect("opens its connection so that a commit is on the disk", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      const settings = yield* Effect.gen(function* () {
        const db = yield* Database.Database
        return [...(yield* db.all(Drizzle.sql`PRAGMA synchronous`)), ...(yield* db.all(Drizzle.sql`PRAGMA fullfsync`))]
      }).pipe(Effect.provide(Database.layer(file)))

      // 2 is FULL.
      assert.deepStrictEqual(settings, [{ synchronous: 2 }, { fullfsync: 1 }])
    })
  )

  it.effect("applies each migration once, however often the file is opened", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      const brief = Brief.Brief.make("# Goal\nExport invoices.\n# Done when\nThe file opens.")
      const create = Effect.flatMap(Store.Store, (store) => store.create(brief))
      yield* create.pipe(Effect.provide(DatabaseFile.store(file)))
      yield* create.pipe(Effect.provide(DatabaseFile.store(file)))

      const applied = yield* DatabaseFile.query(file, "SELECT name FROM __drizzle_migrations")
      assert.strictEqual(applied.length, 2)
    })
  )

  it.effect("cannot be opened when it is no database", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const file = yield* DatabaseFile.newFile
      yield* fileSystem.writeFileString(file, "not a database\n".repeat(100))

      const { error, named, strings } = yield* failingAt(file, open(file))

      assert.deepStrictEqual(error, new Database.NotOpened({ file, reason: "file is not a database" }))
      assert.strictEqual(error.sentence, `The database ${file} cannot be opened: file is not a database.`)
      assert.strictEqual(error.message, "")
      assert.isTrue(strings.includes("DatabaseNotOpened"))
      assert.deepStrictEqual(named, [])
    })
  )
})
