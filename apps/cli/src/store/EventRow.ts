/** An event as a row of the table, and back. The column `text` holds the brief of a creation. */
import * as Effect from "effect/Effect"
import * as Run from "@/domain/Run.ts"
import * as Schema from "@/lib/Schema.ts"
import type * as EventsTable from "@/store/EventsTable.ts"

type Row = typeof EventsTable.events.$inferSelect

const encode = Schema.encodeEffect(Run.Event)

const decodeEvents = Schema.decodeUnknownEffect(Schema.Array(Run.Event))

const decodeCreations = Schema.decodeUnknownEffect(Schema.Array(Run.Created))

/** A row in the form an event is written in. */
const written = ({ tag, runId, at, text }: Row) =>
  tag === "RunCreated" ? { _tag: tag, runId, at, brief: text } : { _tag: tag, runId, at, text }

/** The events of these rows. */
export const events = (rows: ReadonlyArray<Row>) => decodeEvents(rows.map(written))

/** The events of these rows, each of which has to be the creation of a run. */
export const creations = (rows: ReadonlyArray<Row>) => decodeCreations(rows.map(written))

/** The row of an event. An event holds only what its schema writes, so writing one cannot fail. */
export const of = (event: Run.Event) =>
  encode(event).pipe(
    Effect.orDie,
    Effect.map(({ _tag: tag, runId, at, ...rest }) => ({
      tag,
      runId,
      at,
      text: "brief" in rest ? rest.brief : rest.text
    }))
  )
