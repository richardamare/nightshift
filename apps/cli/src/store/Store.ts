/**
 * Keeps runs and messages in one database file. It takes and gives the types of the domain, and it is the only user of
 * the table. A save ends after its transaction was committed, or leaves nothing behind.
 */
import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient"
import * as Drizzle from "drizzle-orm"
import type * as DrizzleErrors from "drizzle-orm/effect-core/errors"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun"
import * as Migrator from "drizzle-orm/effect-sqlite-bun/migrator"
import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Match from "effect/Match"
import * as Path from "effect/Path"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as SqlError from "effect/sql/SqlError"
import type * as Brief from "../domain/Brief.ts"
import * as Event from "../domain/Event.ts"
import type * as Message from "../domain/Message.ts"
import * as Run from "../domain/Run.ts"
import * as RunId from "../domain/RunId.ts"
import * as Text from "../domain/Text.ts"
import * as Table from "./schema.ts"

/** The database could not be opened, read or written. The reason holds no text of a brief or message. */
export class StoreFailed extends Schema.TaggedError<StoreFailed, { readonly brand: unique symbol }>()("StoreFailed", {
  reason: Schema.String
}) {}

type DatabaseError =
  | SqlError.SqlError
  | DrizzleErrors.EffectDrizzleQueryError
  | DrizzleErrors.MigratorInitError
  | Schema.SchemaError

/** SQLite's own message, which says what failed and repeats no value that was given to the statement. */
const sqliteMessage = (error: unknown): string =>
  SqlError.isSqlError(error) && Predicate.isError(error.reason.cause)
    ? error.reason.cause.message
    : "a statement failed"

/** What went wrong, in SQLite's words or in fixed ones, so that nothing a failure says about the data goes on. */
const reasonOf = (error: DatabaseError): string =>
  Match.valueTags(error, {
    SqlError: sqliteMessage,
    EffectDrizzleQueryError: ({ cause }) => sqliteMessage(Cause.isCause(cause) ? Cause.squash(cause) : cause),
    MigratorInitError: () => "the migrations could not be applied",
    SchemaError: () => "a stored row is not an event"
  })

const storeFailed = (error: DatabaseError): StoreFailed => new StoreFailed({ reason: reasonOf(error) })

/** Work on the database, with every way it can fail turned into the one error of the store. */
const database = <A, R>(work: Effect.Effect<A, DatabaseError, R>): Effect.Effect<A, StoreFailed, R> =>
  Effect.mapError(work, storeFailed)

export class Store extends Context.Service<
  Store,
  {
    /** A new run with this brief. Its id is one more than the highest so far, from 1. */
    readonly create: (brief: Brief.Brief) => Effect.Effect<RunId.RunId, StoreFailed>
    readonly addMessage: (
      runId: RunId.RunId,
      text: Message.MessageText
    ) => Effect.Effect<void, RunId.RunNotFound | StoreFailed>
    readonly show: (runId: RunId.RunId) => Effect.Effect<Run.Run, RunId.RunNotFound | StoreFailed>
    /** Every run, the newest first. */
    readonly list: Effect.Effect<ReadonlyArray<Run.RunSummary>, StoreFailed>
  }
>()("nightshift/Store") {}

/** A row in the form an event is written in: the column `text` holds the brief of a creation. */
const written = ({ kind, runId, text, at }: typeof Table.events.$inferSelect) =>
  kind === "run_created" ? { kind, runId, at, brief: text } : { kind, runId, at, text }

const encodeEvent = Schema.encodeEffect(Event.Event)

const decodeEvents = Schema.decodeUnknownEffect(Schema.Array(Event.Event))

const decodeCreations = Schema.decodeUnknownEffect(Schema.Array(Event.RunCreated))

/** The row of an event. An event holds only what its schema writes, so writing one cannot fail. */
const rowOf = (event: Event.Event) =>
  encodeEvent(event).pipe(
    Effect.orDie,
    Effect.map((fields) => ({
      runId: fields.runId,
      kind: fields.kind,
      text: fields.kind === "run_created" ? fields.brief : fields.text,
      at: fields.at
    }))
  )

/**
 * The store on a client that is open already. It sets the client up and applies the migrations that the file lacks.
 */
export const make = Effect.gen(function* () {
  const db = yield* SqliteDrizzle.makeWithDefaults()
  const path = yield* Path.Path
  const migrationsFolder = yield* Effect.orDie(path.fromFileUrl(new URL("../../migrations", import.meta.url)))

  // Both settings belong to the connection, so each open sets them. With them SQLite has a commit written to the disk
  // before it ends, on macOS also past the disk's own cache. No test cuts the power.
  yield* database(
    Effect.gen(function* () {
      yield* db.run(Drizzle.sql`PRAGMA synchronous = FULL`)
      yield* db.run(Drizzle.sql`PRAGMA fullfsync = 1`)
      yield* Migrator.migrate(db, { migrationsFolder })
    })
  )

  // Each save reads what it depends on and inserts in one transaction, which takes the write lock when it begins.
  const create = Effect.fn("Store.create")(function* (brief: Brief.Brief) {
    yield* Effect.annotateCurrentSpan({ byteSize: Text.byteSize(brief) })
    const runId = yield* database(
      db.transaction((tx) =>
        Effect.gen(function* () {
          const [highest] = yield* tx.select({ runId: Drizzle.max(Table.events.runId) }).from(Table.events)
          const next = RunId.RunId.make((highest?.runId ?? 0) + 1)
          const at = yield* DateTime.now
          yield* tx.insert(Table.events).values(yield* rowOf({ kind: "run_created", runId: next, at, brief }))
          return next
        })
      )
    )
    yield* Effect.annotateCurrentSpan({ runId })
    return runId
  })

  const addMessage = Effect.fn("Store.addMessage")(function* (runId: RunId.RunId, text: Message.MessageText) {
    yield* Effect.annotateCurrentSpan({ runId, byteSize: Text.byteSize(text) })
    yield* database(
      db.transaction((tx) =>
        Effect.gen(function* () {
          const creations = yield* tx
            .select({ seq: Table.events.seq })
            .from(Table.events)
            .where(Drizzle.and(Drizzle.eq(Table.events.runId, runId), Drizzle.eq(Table.events.kind, "run_created")))
          if (creations.length === 0) return false
          const at = yield* DateTime.now
          yield* tx.insert(Table.events).values(yield* rowOf({ kind: "message_added", runId, at, text }))
          return true
        })
      )
    ).pipe(
      Effect.filterOrFail(
        (saved) => saved,
        () => new RunId.RunNotFound()
      )
    )
  })

  const show = Effect.fn("Store.show")(function* (runId: RunId.RunId) {
    yield* Effect.annotateCurrentSpan({ runId })
    const events = yield* database(
      db
        .select()
        .from(Table.events)
        .where(
          Drizzle.and(
            Drizzle.eq(Table.events.runId, runId),
            Drizzle.inArray(Table.events.kind, ["run_created", "message_added"])
          )
        )
        .orderBy(Table.events.seq)
        .pipe(Effect.flatMap((rows) => decodeEvents(rows.map(written))))
    )
    const run = yield* Effect.mapError(Effect.fromOption(Run.fromEvents(events)), () => new RunId.RunNotFound())
    yield* Effect.annotateCurrentSpan({ messageCount: run.messages.length })
    return run
  })

  const list = database(
    db
      .select()
      .from(Table.events)
      .where(Drizzle.eq(Table.events.kind, "run_created"))
      .orderBy(Drizzle.desc(Table.events.seq))
      .pipe(
        Effect.flatMap((rows) => decodeCreations(rows.map(written))),
        Effect.map(Array.map(Run.summarize))
      )
  ).pipe(Effect.withSpan("Store.list"))

  return { create, addMessage, show, list }
})

/** The store in this database file, which is created when it is missing. */
export const layer = (filename: string) =>
  Layer.effect(Store, make).pipe(
    Layer.provide(Layer.effectContext(Layer.build(SqliteClient.layer({ filename })).pipe(Effect.mapError(storeFailed))))
  )
