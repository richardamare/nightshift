import * as Vitest from "@effect/vitest"
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "@/lib/Schema.ts"
import * as Brief from "@/domain/Brief.ts"
import * as Message from "@/domain/Message.ts"
import * as Run from "@/domain/Run.ts"

const brief = "# Goal\nExport invoices.\n# Done when\nThe file opens."

const start = "2026-01-02T03:04:05.000Z"

const later = "2026-01-02T04:00:00.000Z"

const earlier = "2026-01-02T02:00:00.000Z"

const time = Schema.decodeSync(Schema.DateTimeUtcFromString)

const created = (runId: number, text: string = brief): Run.Created =>
  Run.Created.make({ runId: Run.Id.make(runId), at: time(start), brief: Brief.Brief.make(text) })

const added = (runId: number, at: string, text: string): Run.Event =>
  Run.MessageAdded.make({ runId: Run.Id.make(runId), at: time(at), text: Message.Text.make(text) })

const message = (text: string, at: string) => Message.Message.make({ text: Message.Text.make(text), savedAt: time(at) })

/** The line of the list for a run, in the form it is written in. */
const listed = (event: Run.Created) => Schema.encodeSync(Run.Summary)(Run.summarize(event))

describe("a run", () => {
  it("has the brief it was created with and its messages in the order of its events, not of the clock", () => {
    const run = Run.fromEvents([created(1), added(1, later, "first"), added(1, earlier, "second")])
    const { id, createdAt, brief: kept, messages } = Option.getOrThrow(run)

    assert.deepStrictEqual(
      { id, createdAt, brief: kept, messages },
      {
        id: Run.Id.make(1),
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

  it("is written and read by its schema", () => {
    const run = Option.getOrThrow(Run.fromEvents([created(1), added(1, later, "first")]))
    const written = Schema.encodeSync(Run.Run)(run)

    assert.deepStrictEqual(written, {
      _tag: "Run",
      id: 1,
      createdAt: start,
      brief,
      messages: [{ _tag: "Message", text: "first", savedAt: later }]
    })
    assert.deepStrictEqual(Schema.decodeSync(Run.Run)(written), run)
  })
})

describe("a run in the list", () => {
  it("has the first line of its goal", () => {
    assert.deepStrictEqual(listed(created(7)), {
      _tag: "RunSummary",
      id: 7,
      createdAt: start,
      goal: Schema.Text.make("Export invoices.")
    })
  })

  it("has no goal when its stored brief has none", () => {
    assert.deepStrictEqual(listed(created(7, "no sections")), { _tag: "RunSummary", id: 7, createdAt: start })
  })
})

const readId = (typed: string): number => Result.getOrThrow(Run.parseId(typed))

describe("a run id", () => {
  it.each([
    ["1", 1],
    ["42", 42],
    ["9007199254740991", 9007199254740991]
  ])("is read from %s", (typed, id) => {
    assert.strictEqual(readId(typed), id)
  })

  it.each([
    "",
    "0",
    "01",
    "1.0",
    "1e0",
    "0x1",
    "+1",
    "-1",
    " 1",
    "1 ",
    "1\n",
    "abc",
    // Past the largest whole number that is exact, where two spellings would name one run.
    "9007199254740992",
    "9007199254740993"
  ])("is not read from %j, which names no run", (typed) => {
    assert.deepStrictEqual(Run.parseId(typed), Result.fail(new Run.NotFound({ id: typed })))
  })

  it.each(["7", "01", "0", "9007199254740992"])("says which number has no run: %s", (id) => {
    assert.strictEqual(new Run.NotFound({ id }).message, `There is no run ${id}.`)
  })

  // What was typed for an id may be the text of a message that was given without one.
  it.each(["", "abc", "1e0", "-1", " 1", "1\n", "Add 2 columns"])("does not repeat %j, which is no number", (id) => {
    assert.strictEqual(
      new Run.NotFound({ id }).message,
      `That is not the id of a run, so look for it with "nightshift run list".`
    )
  })

  it.each([0, -1, 1.5, Number.NaN])("is never %d", (value) => {
    assert.isTrue(Option.isNone(Schema.decodeOption(Run.Id)(value)))
  })

  it("is not any number", () => {
    Vitest.expectTypeOf<number>().not.toExtend<Run.Id>()
  })
})

const readEvent = Schema.decodeUnknownOption(Run.Event)

const storedCreation = { _tag: "RunCreated", runId: 1, at: start, brief }

const storedMessage = { _tag: "MessageAdded", runId: 1, at: start, text: "Use the new format." }

describe("an event", () => {
  it.each([storedCreation, storedMessage])("of tag $_tag is read and written back the same", (stored) => {
    const written = readEvent(stored).pipe(Option.map(Schema.encodeSync(Run.Event)))

    assert.deepStrictEqual(written, Option.some(stored))
  })

  it("keeps a stored brief that would not be accepted", () => {
    assert.isTrue(Option.isSome(readEvent({ ...storedCreation, brief: "no sections" })))
  })

  it.each([
    ["the creation of a run with the text of a message", { ...storedMessage, _tag: "RunCreated" }],
    ["a message with the brief of a run", { ...storedCreation, _tag: "MessageAdded" }],
    ["a blank message", { ...storedMessage, text: " " }],
    ["a text with a lone surrogate", { ...storedMessage, text: "\uD800" }],
    ["a brief with a lone surrogate", { ...storedCreation, brief: "\uD800" }],
    ["a run number that is not one", { ...storedMessage, runId: 0 }],
    ["a time that is not one", { ...storedMessage, at: "yesterday" }],
    ["another tag", { ...storedMessage, _tag: "RunRemoved" }]
  ])("is not %s", (_, stored) => {
    assert.isTrue(Option.isNone(readEvent(stored)))
  })
})
