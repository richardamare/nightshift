/**
 * Keeps runs and messages. It takes and gives the types of the domain. A save ends after its transaction was committed,
 * or leaves nothing behind.
 */
import * as Drizzle from "drizzle-orm"
import * as Context from "effect/Context"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type * as Brief from "@/domain/Brief.ts"
import type * as Message from "@/domain/Message.ts"
import * as Run from "@/domain/Run.ts"
import * as Utf8 from "@/lib/Utf8.ts"
import * as Database from "@/store/Database.ts"
import * as EventRow from "@/store/EventRow.ts"
import * as EventsTable from "@/store/EventsTable.ts"

const { events } = EventsTable

export class Store extends Context.Service<
  Store,
  {
    /** A new run with this brief and its goal line. Its id is one more than the highest so far, from 1. */
    readonly create: (accepted: Brief.Accepted) => Effect.Effect<Run.Id, Database.Failed>
    readonly addMessage: (id: Run.Id, text: Message.Text) => Effect.Effect<void, Run.NotFound | Database.Failed>
    readonly show: (id: Run.Id) => Effect.Effect<Run.Run, Run.NotFound | Database.Failed>
    /** Every run, the newest first. */
    readonly list: Effect.Effect<ReadonlyArray<Run.Summary>, Database.Failed>
  }
>()("nightshift/Store") {}

const notFound = (id: Run.Id) => new Run.NotFound({ id: String(id) })

const make = Effect.gen(function* () {
  const db = yield* Database.Database

  // Each save reads what it depends on and inserts in one transaction, which takes the write lock when it begins.
  const create = Effect.fn("Store.create")(function* ({ brief, goal }: Brief.Accepted) {
    yield* Effect.annotateCurrentSpan({ byteSize: Utf8.byteSize(brief) })
    const runId = yield* Database.attempt(
      db.transaction((tx) =>
        Effect.gen(function* () {
          const [highest] = yield* tx.select({ runId: Drizzle.max(events.runId) }).from(events)
          const next = Run.Id.make((highest?.runId ?? 0) + 1)
          const at = yield* DateTime.now
          yield* tx.insert(events).values(yield* EventRow.of(Run.Created.make({ runId: next, at, brief, goal })))
          return next
        })
      )
    )
    yield* Effect.annotateCurrentSpan({ runId })
    return runId
  })

  const addMessage = Effect.fn("Store.addMessage")(function* (runId: Run.Id, text: Message.Text) {
    yield* Effect.annotateCurrentSpan({ runId, byteSize: Utf8.byteSize(text) })
    yield* Database.attempt(
      db.transaction((tx) =>
        Effect.gen(function* () {
          const creations = yield* tx
            .select({ seq: events.seq })
            .from(events)
            .where(Drizzle.and(Drizzle.eq(events.runId, runId), Drizzle.eq(events.tag, "RunCreated")))
          if (creations.length === 0) return false
          const at = yield* DateTime.now
          yield* tx.insert(events).values(yield* EventRow.of(Run.MessageAdded.make({ runId, at, text })))
          return true
        })
      )
    ).pipe(
      Effect.filterOrFail(
        (saved) => saved,
        () => notFound(runId)
      )
    )
  })

  const show = Effect.fn("Store.show")(function* (runId: Run.Id) {
    yield* Effect.annotateCurrentSpan({ runId })
    const found = yield* Database.attempt(
      db
        .select()
        .from(events)
        .where(
          Drizzle.and(Drizzle.eq(events.runId, runId), Drizzle.inArray(events.tag, ["RunCreated", "MessageAdded"]))
        )
        .orderBy(events.seq)
        .pipe(Effect.flatMap(EventRow.events))
    )
    const run = yield* Effect.mapError(Effect.fromOption(Run.fromEvents(found)), () => notFound(runId))
    yield* Effect.annotateCurrentSpan({ messageCount: run.messages.length })
    return run
  })

  // The column of the texts is not selected, so no brief is read, however long it takes to read one.
  const list = Database.attempt(
    db
      .select({ runId: events.runId, at: events.at, goal: events.goal })
      .from(events)
      .where(Drizzle.eq(events.tag, "RunCreated"))
      .orderBy(Drizzle.desc(events.seq))
      .pipe(Effect.flatMap(EventRow.summaries))
  ).pipe(Effect.withSpan("Store.list"))

  return { create, addMessage, show, list }
})

/** The store on the open database. */
export const layer = Layer.effect(Store, make)
