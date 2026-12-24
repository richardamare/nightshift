/** A run, whole or as one line of the list of runs, built from its events. */
import * as Array from "effect/Array"
import * as Brand from "effect/Brand"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Brief from "./Brief.ts"
import type * as Event from "./Event.ts"
import * as Message from "./Message.ts"
import * as RunId from "./RunId.ts"
import * as Text from "./Text.ts"

/** What a run holds. An answer that carries a run is described by this schema; reading one gives no `Run`. */
export const RunFields = Schema.Struct({
  id: RunId.RunId,
  createdAt: Schema.DateTimeUtcFromString,
  brief: Brief.Brief,
  /** In the order they were added. */
  messages: Schema.Array(Message.Message)
})

/**
 * A run, as `fromEvents` builds it. The brand refuses a run written by hand. It stays on an edited copy of a run, so
 * what a run holds is what its events say only while nothing copies one with other fields.
 */
export type Run = typeof RunFields.Type & Brand.Brand<"Run">

const run = Brand.nominal<Run>()

export const RunSummary = Schema.Struct({
  id: RunId.RunId,
  createdAt: Schema.DateTimeUtcFromString,
  goal: Schema.OptionFromOptionalKey(Text.Text)
})

export type RunSummary = typeof RunSummary.Type

export const summarize = (created: Event.RunCreated): RunSummary => ({
  id: created.runId,
  createdAt: created.at,
  goal: Brief.goal(created.brief)
})

/**
 * The run that these events created, with its messages in the order of the events. Events of other runs are passed
 * over, and without the event that created it there is no run.
 */
export const fromEvents = (events: ReadonlyArray<Event.Event>): Option.Option<Run> =>
  Array.findFirst(events, (event) => event.kind === "run_created").pipe(
    Option.map((created) =>
      run({
        id: created.runId,
        createdAt: created.at,
        brief: created.brief,
        messages: events.flatMap((event) =>
          event.kind === "message_added" && event.runId === created.runId
            ? [{ text: event.text, savedAt: event.at }]
            : []
        )
      })
    )
  )
