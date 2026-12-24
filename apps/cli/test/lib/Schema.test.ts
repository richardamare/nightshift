import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Schema from "@/lib/Schema.ts"

const read = Schema.decodeOption(Schema.Text)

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
})
