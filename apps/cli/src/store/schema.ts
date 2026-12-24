/**
 * The table of the store, as drizzle-kit reads it to write the migrations. A migration that was merged is never edited.
 * The two triggers that keep a row from changing or going are a migration written by hand, because a schema of Drizzle
 * has none.
 */
import * as Drizzle from "drizzle-orm"
import * as Sqlite from "drizzle-orm/sqlite-core"
import type * as Event from "../domain/Event.ts"

const kinds = ["run_created", "message_added"] as const satisfies ReadonlyArray<Event.Event["kind"]>

/** One row for each event. A run is the row of its creation and the rows of what happened to it afterwards. */
export const events = Sqlite.sqliteTable(
  "events",
  {
    /** The order of the rows. A time is what the clock said, which is not always the order. */
    seq: Sqlite.integer().primaryKey({ autoIncrement: true }),
    runId: Sqlite.integer("run_id").notNull(),
    kind: Sqlite.text({ enum: kinds }).notNull(),
    /** The brief of a `run_created`, the text of a `message_added`. */
    text: Sqlite.text().notNull(),
    at: Sqlite.text().notNull()
  },
  (table) => [
    Sqlite.uniqueIndex("one_brief_per_run")
      .on(table.runId)
      .where(Drizzle.sql`kind = 'run_created'`),
    Sqlite.check("known_kind", Drizzle.sql`kind IN ('run_created', 'message_added')`)
  ]
)
