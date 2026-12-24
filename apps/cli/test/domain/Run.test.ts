import * as Vitest from "@effect/vitest"
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Brief from "../../src/domain/Brief.ts"
import type * as Event from "../../src/domain/Event.ts"
import * as Message from "../../src/domain/Message.ts"
import * as Run from "../../src/domain/Run.ts"
import * as RunId from "../../src/domain/RunId.ts"
import * as Text from "../../src/domain/Text.ts"

const brief = "# Goal\nExport invoices.\n# Done when\nThe file opens."

const start = "2026-01-02T03:04:05.000Z"

const later = "2026-01-02T04:00:00.000Z"

const earlier = "2026-01-02T02:00:00.000Z"

const time = Schema.decodeSync(Schema.DateTimeUtcFromString)

const created = (runId: number, text: string = brief): Event.RunCreated => ({
  kind: "run_created",
  runId: RunId.RunId.make(runId),
  at: time(start),
  brief: Brief.Brief.make(text)
})

const added = (runId: number, at: string, text: string): Event.Event => ({
  kind: "message_added",
  runId: RunId.RunId.make(runId),
  at: time(at),
  text: Message.MessageText.make(text)
})

const message = (text: string, at: string) => ({ text: Message.MessageText.make(text), savedAt: time(at) })

/** The line of the list for a run, in the form it is written in. */
const listed = (event: Event.RunCreated) => Schema.encodeSync(Run.RunSummary)(Run.summarize(event))

describe("a run", () => {
  it("has the brief it was created with and its messages in the order of its events, not of the clock", () => {
    const run = Run.fromEvents([created(1), added(1, later, "first"), added(1, earlier, "second")])
    const { id, createdAt, brief: kept, messages } = Option.getOrThrow(run)

    assert.deepStrictEqual(
      { id, createdAt, brief: kept, messages },
      {
        id: RunId.RunId.make(1),
        createdAt: time(start),
        brief: Brief.Brief.make(brief),
        messages: [message("first", later), message("second", earlier)]
      }
    )
  })

  it("has no message of another run", () => {
    const run = Run.fromEvents([created(1), added(2, later, "elsewhere"), added(1, later, "here")])

    assert.deepStrictEqual(Option.getOrThrow(run).messages, [message("here", later)])
  })

  it.each([
    ["no events", []],
    ["messages alone", [added(1, later, "first")]]
  ])("is not built from %s", (_, events) => {
    assert.isTrue(Option.isNone(Run.fromEvents(events)))
  })

  it("comes from its events only", () => {
    Vitest.expectTypeOf<typeof Run.RunFields.Type>().not.toExtend<Run.Run>()
  })

  it("is written and read by the schema of its fields", () => {
    const run = Option.getOrThrow(Run.fromEvents([created(1), added(1, later, "first")]))
    const written = Schema.encodeSync(Run.RunFields)(run)

    assert.deepStrictEqual(written, { id: 1, createdAt: start, brief, messages: [{ text: "first", savedAt: later }] })
    assert.deepStrictEqual(Schema.decodeSync(Run.RunFields)(written), { ...run })
  })
})

describe("a run in the list", () => {
  it("has the first line of its goal", () => {
    assert.deepStrictEqual(listed(created(7)), { id: 7, createdAt: start, goal: Text.Text.make("Export invoices.") })
  })

  it("has no goal when its stored brief has none", () => {
    assert.deepStrictEqual(listed(created(7, "no sections")), { id: 7, createdAt: start })
  })
})
