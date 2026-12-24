/**
 * An event as a row of the table, and back. The column `text` holds the brief of a creation, and `goal` its goal line,
 * from which the list of runs is read.
 */
import * as Effect from "effect/Effect"
import * as Run from "@/domain/Run.ts"
import * as Schema from "@/lib/Schema.ts"
import type * as EventsTable from "@/store/EventsTable.ts"

type Row = typeof EventsTable.events.$inferSelect

const encode = Schema.encodeEffect(Run.Event)

const decodeEvents = Schema.decodeUnknownEffect(Schema.Array(Run.Event))

const decodeSummaries = Schema.decodeUnknownEffect(Schema.Array(Run.Summary))

/** A row in the form an event is written in. */
const written = ({ tag, runId, at, text, goal }: Row) =>
  tag === "RunCreated" ? { _tag: tag, runId, at, brief: text, goal } : { _tag: tag, runId, at, text }

/** The events of these rows. */
export const events = (rows: ReadonlyArray<Row>) => decodeEvents(rows.map(written))

/** The lines of the list of runs, from what it reads of the row of each creation. */
export const summaries = (rows: ReadonlyArray<Pick<Row, "runId" | "at" | "goal">>) =>
  decodeSummaries(rows.map(({ runId, at, goal }) => ({ _tag: "RunSummary", id: runId, createdAt: at, goal })))

/** The row of an event. An event holds only what its schema writes, so writing one cannot fail. */
export const of = (event: Run.Event) =>
  encode(event).pipe(
    Effect.orDie,
    Effect.map(({ _tag: tag, runId, at, ...rest }) => ({
      tag,
      runId,
      at,
      ...("brief" in rest ? { text: rest.brief, goal: rest.goal } : { text: rest.text })
    }))
  )
