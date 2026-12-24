/**
 * The table of the store, as drizzle-kit reads it to write the migrations. A migration that was merged is never edited.
 * The two triggers that keep a row from changing or going are a migration written by hand, because a schema of Drizzle
 * has none.
 */
import * as Drizzle from "drizzle-orm"
import * as Sqlite from "drizzle-orm/sqlite-core"
import type * as Run from "@/domain/Run.ts"

const tags = ["RunCreated", "MessageAdded"] as const satisfies ReadonlyArray<Run.Event["_tag"]>

/** One row for each event. A run is the row of its creation and the rows of what happened to it afterwards. */
export const events = Sqlite.sqliteTable(
  "events",
  {
    /** The order of the rows. A time is what the clock said, which is not always the order. */
    seq: Sqlite.integer().primaryKey({ autoIncrement: true }),
    /** The tag of the event. */
    tag: Sqlite.text("kind", { enum: tags }).notNull(),
    runId: Sqlite.integer("run_id").notNull(),
    at: Sqlite.text().notNull(),
    /** The brief of a `RunCreated`, the text of a `MessageAdded`. */
    text: Sqlite.text().notNull(),
    /** The goal line of a `RunCreated`, apart from its brief so that the list of runs reads no brief. */
    goal: Sqlite.text()
  },
  (table) => [
    Sqlite.uniqueIndex("one_brief_per_run")
      .on(table.runId)
      .where(Drizzle.sql`kind = 'RunCreated'`),
    Sqlite.check("known_kind", Drizzle.sql`kind IN ('RunCreated', 'MessageAdded')`)
  ]
)
