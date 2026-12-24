/** A run: its id, what happened to it, and what those events add up to. */
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Brief from "@/domain/Brief.ts"
import * as Message from "@/domain/Message.ts"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

/** The number of a run, counted from 1. */
export const Id = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(Schema.brand("RunId"))

export type Id = typeof Id.Type

const allDigits = /^[0-9]+$/

/**
 * No run has this id. It is the id as it was typed, which need not be a number and may be the text of a message that was
 * given without one. So the sentence repeats it only when it is all digits.
 */
export class NotFound extends Schema.TaggedError<NotFound, { readonly brand: unique symbol }>()("RunNotFound", {
  id: Schema.String
}) {
  override get message(): Sentence.Sentence {
    return allDigits.test(this.id)
      ? `There is no run ${this.id}.`
      : `That is not the id of a run, so look for it with "nightshift run list".`
  }
}

/** A run id is written one way: digits, the first of them not a zero. `01` and `1e0` name no run. */
const spelling = /^[1-9][0-9]*$/

const asId = Schema.decodeOption(Id)

export const parseId = (typed: string): Result.Result<Id, NotFound> =>
  Result.fromOption(
    Option.liftPredicate(typed, (text) => spelling.test(text)).pipe(Option.flatMap((digits) => asId(Number(digits)))),
    () => new NotFound({ id: typed })
  )

const happened = { runId: Id, at: Schema.DateTimeUtcFromString }

export const Created = Schema.TaggedStruct("RunCreated", { ...happened, brief: Brief.Brief })

export type Created = typeof Created.Type

export const MessageAdded = Schema.TaggedStruct("MessageAdded", { ...happened, text: Message.Text })

/** What happened to a run. Everything known about a run is in its events. */
export const Event = Schema.Union([Created, MessageAdded]).pipe(Schema.toTaggedUnion("_tag"))

export type Event = typeof Event.Type

/** A run with all it holds. `fromEvents` builds one from its events, and a client reads one that was sent. */
export const Run = Schema.TaggedStruct("Run", {
  id: Id,
  createdAt: Schema.DateTimeUtcFromString,
  brief: Brief.Brief,
  /** In the order they were added. */
  messages: Schema.Array(Message.Message)
})

export type Run = typeof Run.Type

/** One line of the list of runs. */
export const Summary = Schema.TaggedStruct("RunSummary", {
  id: Id,
  createdAt: Schema.DateTimeUtcFromString,
  goal: Schema.OptionFromOptionalKey(Schema.Text)
})

export type Summary = typeof Summary.Type

export const summarize = ({ runId, at, brief }: Created): Summary =>
  Summary.make({ id: runId, createdAt: at, goal: Brief.goal(brief) })

/**
 * The run that these events created, with its messages in the order of the events. Events of other runs are passed
 * over, and without the event that created it there is no run.
 */
export const fromEvents = (events: ReadonlyArray<Event>): Option.Option<Run> =>
  Array.findFirst(events, Event.guards.RunCreated).pipe(
    Option.map(({ runId, at, brief }) =>
      Run.make({
        id: runId,
        createdAt: at,
        brief,
        messages: events
          .filter(Event.guards.MessageAdded)
          .filter((added) => added.runId === runId)
          .map((added) => Message.Message.make({ text: added.text, savedAt: added.at }))
      })
    )
  )
