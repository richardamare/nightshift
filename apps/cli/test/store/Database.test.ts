import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Drizzle from "drizzle-orm"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import * as DataFolder from "@/settings/DataFolder.ts"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"
import * as Recording from "../recording.ts"
import * as DatabaseFile from "./databaseFile.ts"

/** Opens the database in the file and closes it again. */
const open = (file: string) => Database.Database.pipe(Effect.provide(Database.layer(file)))

/** Fails the work inside a span and gives its error, with every string an exporter would take that names the path. */
const failingAt = <A, E, R>(path: string, work: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { spans, tracer } = Recording.recording()
    const error = yield* work.pipe(Effect.withSpan("caller"), Effect.withTracer(tracer), Effect.flip)
    const strings = Recording.stringsIn(spans.map(Recording.exported))
    // The name of the error is there, so the search reaches into the failure of the span.
    assert.isTrue(strings.some((found) => found.includes("caller")))
    return { error, named: strings.filter((found) => found.includes(path)), strings }
  })

layer(BunServices.layer)("the database file", (it) => {
  it.effect("says that the data folder cannot be made, without its path", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const file = yield* DatabaseFile.newFile
      yield* fileSystem.writeFileString(file, "")
      const folder = path.join(file, "data")

      const { error, named, strings } = yield* failingAt(folder, Database.fileIn(folder))

      assert.deepStrictEqual(error, new DataFolder.NotMade())
      assert.strictEqual(
        error.message,
        "The data folder cannot be made, so check NIGHTSHIFT_HOME and the permissions above it."
      )
      assert.isTrue(strings.includes("Database.fileIn"))
      assert.isTrue(strings.includes("DataFolderNotMade"))
      assert.deepStrictEqual(named, [])
    })
  )

  it.effect("is opened under one span, which holds every statement of the setup and the migrations", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      const { spans, tracer } = Recording.recording()

      yield* open(file).pipe(Effect.withTracer(tracer))

      assert.deepStrictEqual(
        spans.filter((span) => Option.isNone(span.parent)).map((span) => span.name),
        ["Database.open"]
      )
      assert.isTrue(spans.some((span) => span.name === "sqlite"))
    })
  )

  it.effect("gives the cause of a failure nobody foresaw to the recorder inside its span", () =>
    Effect.gen(function* () {
      const file = yield* DatabaseFile.newFile
      const path = yield* Path.Path
      const { spans, tracer } = Recording.recording()
      const recorded: Array<string> = []

      const exit = yield* open(file).pipe(
        Effect.provideService(Path.Path, { ...path, fromFileUrl: () => Effect.die(new Error("a path")) }),
        Effect.provideService(Unforeseen.Recorder, () =>
          Effect.map(Effect.orDie(Effect.currentSpan), (span) => void recorded.push(span.name))
        ),
        Effect.withTracer(tracer),
        Effect.exit
      )

      assert.isTrue(Exit.hasDies(exit))
      assert.deepStrictEqual(recorded, ["Database.open"])
      const strings = Recording.stringsIn(spans.map(Recording.exported))
      assert.isTrue(strings.includes("Unforeseen"))
      assert.deepStrictEqual(
        strings.filter((found) => found.includes("a path")),
        []
      )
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
      const accepted = DatabaseFile.accepted("# Goal\nExport invoices.\n# Done when\nThe file opens.")
      const create = Effect.flatMap(Store.Store, (store) => store.create(accepted))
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

      assert.deepStrictEqual(error, new Database.NotOpened({ reason: "file is not a database" }))
      assert.strictEqual(
        error.message,
        "The database nightshift.db in the data folder cannot be opened: file is not a database."
      )
      assert.isTrue(strings.includes("DatabaseNotOpened"))
      assert.deepStrictEqual(named, [])
    })
  )
})
