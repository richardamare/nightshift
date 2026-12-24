/** A run, whole or as one line of the list of runs, built from its events. */
import * as Array from "effect/Array"
import * as Brand from "effect/Brand"
import type * as DateTime from "effect/DateTime"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Brief from "./Brief.ts"
import type * as Event from "./Event.ts"
import type * as Message from "./Message.ts"
import * as RunId from "./RunId.ts"
import * as Text from "./Text.ts"

/** Only `fromEvents` gives a run, so what it holds is what its events say. */
export type Run = {
  readonly id: RunId.RunId
  readonly createdAt: DateTime.Utc
  readonly brief: Brief.Brief
  /** In the order they were added. */
  readonly messages: ReadonlyArray<Message.Message>
} & Brand.Brand<"Run">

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
