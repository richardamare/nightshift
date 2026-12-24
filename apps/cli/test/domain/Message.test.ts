import * as Vitest from "@effect/vitest"
import { assert, describe, it } from "@effect/vitest"
import * as Result from "effect/Result"
import * as Message from "@/domain/Message.ts"
import * as Schema from "@/lib/Schema.ts"

const accept = (text: string) => Message.accept(Schema.Text.make(text))

describe("the text of a message", () => {
  it.each(["Use the new format.", "  - indented\r\n", "\uFEFFx", "\u0000"])("keeps %j as it is", (text) => {
    assert.deepStrictEqual(accept(text), Result.succeed(Message.Text.make(text)))
  })

  it.each(["", " ", "\t\r\n", "\u00A0\u2003", "\uFEFF"])("refuses %j as blank", (text) => {
    const refused = Result.match(accept(text), { onSuccess: () => "accepted", onFailure: ({ _tag }) => _tag })

    assert.strictEqual(refused, "MessageBlank")
  })

  it("is refused with a sentence", () => {
    const refused = new Message.Blank()

    assert.strictEqual(refused.sentence, "The message is empty. Write its text and send it again.")
    assert.strictEqual(refused.message, "")
  })

  it("is not any text", () => {
    Vitest.expectTypeOf<Schema.Text>().not.toExtend<Message.Text>()
  })
})
