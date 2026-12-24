import { assert, describe, it } from "@effect/vitest"
import * as Schema from "@/lib/Schema.ts"
import * as Utf8 from "@/lib/Utf8.ts"

describe("the size of a text", () => {
  it.each([
    ["", 0],
    ["abc", 3],
    ["č", 2],
    ["\u{1F9FE}", 4]
  ])("measures %j as %i bytes", (text, bytes) => {
    assert.strictEqual(Utf8.byteSize(Schema.Text.make(text)), bytes)
  })
})
