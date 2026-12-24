import * as Vitest from "@effect/vitest"
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as RunId from "../../src/domain/RunId.ts"

const read = (typed: string): number | string =>
  Result.match(RunId.parse(typed), { onSuccess: (id): number | string => id, onFailure: ({ _tag }) => _tag })

describe("a run id", () => {
  it.each([
    ["1", 1],
    ["42", 42],
    ["9007199254740991", 9007199254740991]
  ])("is read from %s", (typed, id) => {
    assert.strictEqual(read(typed), id)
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
    assert.strictEqual(read(typed), "RunNotFound")
  })

  it.each([0, -1, 1.5, Number.NaN])("is never %d", (value) => {
    assert.isTrue(Option.isNone(Schema.decodeOption(RunId.RunId)(value)))
  })

  it("is not any number", () => {
    Vitest.expectTypeOf<number>().not.toExtend<RunId.RunId>()
  })
})
