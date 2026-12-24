/** A run: its id, what happened to it, and what those events add up to. */
import * as Array from "effect/Array"
import * as Brand from "effect/Brand"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Brief from "@/domain/Brief.ts"
import * as Message from "@/domain/Message.ts"
import * as Schema from "@/lib/Schema.ts"

export const Id = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(Schema.brand("RunId"))

export type Id = typeof Id.Type

export class NotFound extends Schema.TaggedError<NotFound, { readonly brand: unique symbol }>()("RunNotFound", {}) {}

/** A run id is written one way: digits, the first of them not a zero. `01` and `1e0` name no run. */
const spelling = /^[1-9][0-9]*$/

const asId = Schema.decodeOption(Id)

export const parseId = (typed: string): Result.Result<Id, NotFound> =>
  Result.fromOption(
    Option.liftPredicate(typed, (text) => spelling.test(text)).pipe(Option.flatMap((digits) => asId(Number(digits)))),
    () => new NotFound()
  )

const happened = { runId: Id, at: Schema.DateTimeUtcFromString }

export const Created = Schema.TaggedStruct("RunCreated", { ...happened, brief: Brief.Brief })

export type Created = typeof Created.Type

export const MessageAdded = Schema.TaggedStruct("MessageAdded", { ...happened, text: Message.Text })

/** What happened to a run. Everything known about a run is in its events. */
export const Event = Schema.Union([Created, MessageAdded]).pipe(Schema.toTaggedUnion("_tag"))

export type Event = typeof Event.Type

/** What a run holds. Reading the written form by this schema gives these fields and not a `Run`. */
export const RunFields = Schema.Struct({
  id: Id,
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

/** One line of the list of runs. */
export const Summary = Schema.Struct({
  id: Id,
  createdAt: Schema.DateTimeUtcFromString,
  goal: Schema.OptionFromOptionalKey(Schema.Text)
})

export type Summary = typeof Summary.Type

export const summarize = (created: Created): Summary => ({
  id: created.runId,
  createdAt: created.at,
  goal: Brief.goal(created.brief)
})

/**
 * The run that these events created, with its messages in the order of the events. Events of other runs are passed
 * over, and without the event that created it there is no run.
 */
export const fromEvents = (events: ReadonlyArray<Event>): Option.Option<Run> =>
  Array.findFirst(events, Event.guards.RunCreated).pipe(
    Option.map((created) =>
      run({
        id: created.runId,
        createdAt: created.at,
        brief: created.brief,
        messages: events
          .filter(Event.guards.MessageAdded)
          .filter((added) => added.runId === created.runId)
          .map((added) => ({ text: added.text, savedAt: added.at }))
      })
    )
  )
