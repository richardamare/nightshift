import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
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

describe("decoding bytes", () => {
  it("keeps a byte order mark, carriage returns and a text without a final newline", () => {
    const written = "\uFEFFPřehled\r\n\u0000\u{1F9FE}"

    assert.deepStrictEqual(Utf8.decode(new TextEncoder().encode(written)), Option.some(Schema.Text.make(written)))
    assert.deepStrictEqual(Utf8.decode(new Uint8Array()), Option.some(Schema.Text.make("")))
  })

  it.each([
    ["a byte that UTF-8 never has", [0x61, 0xff, 0x62]],
    ["a character that stops short", [0x61, 0xc4]],
    ["a surrogate", [0xed, 0xa0, 0x80]]
  ])("refuses %s", (_, bytes) => {
    assert.deepStrictEqual(Utf8.decode(new Uint8Array(bytes)), Option.none())
  })
})
