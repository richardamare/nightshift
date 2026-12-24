import * as Vitest from "@effect/vitest"
import { assert, describe, it } from "@effect/vitest"
import * as Result from "effect/Result"
import * as Message from "../../src/domain/Message.ts"
import * as Text from "../../src/domain/Text.ts"

const accept = (text: string) => Message.accept(Text.Text.make(text))

describe("the text of a message", () => {
  it.each(["Use the new format.", "  - indented\r\n", "\uFEFFx", "\u0000"])("keeps %j as it is", (text) => {
    assert.deepStrictEqual(accept(text), Result.succeed(Message.MessageText.make(text)))
  })

  it.each(["", " ", "\t\r\n", "\u00A0\u2003", "\uFEFF"])("refuses %j as blank", (text) => {
    const refused = Result.match(accept(text), { onSuccess: () => "accepted", onFailure: ({ _tag }) => _tag })

    assert.strictEqual(refused, "MessageBlank")
  })

  it("is not any text", () => {
    Vitest.expectTypeOf<Text.Text>().not.toExtend<Message.MessageText>()
  })
})
