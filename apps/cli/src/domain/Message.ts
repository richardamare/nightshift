/** A message is text a person adds to a run, together with the time it was saved. It is never blank. */
import * as Result from "effect/Result"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

export const Text = Schema.Text.check(
  Schema.makeFilter((text) => text.trim() !== "", { expected: "text with more than white space" })
).pipe(Schema.brand("MessageText"))

export type Text = typeof Text.Type

export const Message = Schema.TaggedStruct("Message", { text: Text, savedAt: Schema.DateTimeUtcFromString })

export type Message = typeof Message.Type

export class Blank extends Schema.TaggedError<Blank, { readonly brand: unique symbol }>()("MessageBlank", {}) {
  override get message(): Sentence.Sentence {
    return "The message is empty. Write its text and send it again."
  }
}

const asText = Schema.decodeOption(Text)

/** The text of a message, unchanged, when it holds more than white space. */
export const accept = (text: Schema.Text): Result.Result<Text, Blank> =>
  Result.fromOption(asText(text), () => new Blank())
