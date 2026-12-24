import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Drizzle from "drizzle-orm"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Brief from "@/domain/Brief.ts"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"
import * as DatabaseFile from "./databaseFile.ts"

/** Opens the database in the file and closes it again. */
const open = (file: string) => Database.Database.pipe(Effect.provide(Database.layer(file)))

layer(BunServices.layer)("the database file", (it) => {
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

      const failed = yield* Effect.flip(open(file))

      assert.deepStrictEqual(failed, new Database.NotOpened({ file, reason: "file is not a database" }))
    })
  )
})
