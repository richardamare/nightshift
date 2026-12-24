import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Text from "../../src/domain/Text.ts"

const read = Schema.decodeOption(Text.Text)

describe("text that can be kept", () => {
  it.each(["", "Export invoices.", "Účty za březen \u{1F9FE}", "\uFEFFone\u0000two\r\n"])(
    "takes %j as it is",
    (text) => {
      assert.strictEqual(Option.getOrThrow(read(text)), text)
    }
  )

  it.each(["\uD800", "\uDC00", "a\uD83Eb", "\uDDFE\uD83E"])("refuses %j, which has a lone surrogate", (text) => {
    assert.isTrue(Option.isNone(read(text)))
  })

  it.each([
    ["", 0],
    ["abc", 3],
    ["č", 2],
    ["\u{1F9FE}", 4]
  ])("measures %j as %i bytes", (text, bytes) => {
    assert.strictEqual(Text.byteSize(Text.Text.make(text)), bytes)
  })
})
