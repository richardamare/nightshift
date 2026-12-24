import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Event from "../../src/domain/Event.ts"

const read = Schema.decodeUnknownOption(Event.Event)

const at = "2026-01-02T03:04:05.000Z"

const created = { kind: "run_created", runId: 1, at, brief: "# Goal\nExport invoices.\n# Done when\nThe file opens." }

const added = { kind: "message_added", runId: 1, at, text: "Use the new format." }

describe("an event", () => {
  it.each([created, added])("of kind $kind is read and written back the same", (stored) => {
    const written = read(stored).pipe(Option.map(Schema.encodeSync(Event.Event)))

    assert.deepStrictEqual(written, Option.some(stored))
  })

  it("keeps a stored brief that would not be accepted", () => {
    assert.isTrue(Option.isSome(read({ ...created, brief: "no sections" })))
  })

  it.each([
    ["the creation of a run with the text of a message", { ...added, kind: "run_created" }],
    ["a message with the brief of a run", { ...created, kind: "message_added" }],
    ["a blank message", { ...added, text: " " }],
    ["a text with a lone surrogate", { ...added, text: "\uD800" }],
    ["a brief with a lone surrogate", { ...created, brief: "\uD800" }],
    ["a run number that is not one", { ...added, runId: 0 }],
    ["a time that is not one", { ...added, at: "yesterday" }],
    ["another kind", { ...added, kind: "run_removed" }]
  ])("is not %s", (_, stored) => {
    assert.isTrue(Option.isNone(read(stored)))
  })
})
