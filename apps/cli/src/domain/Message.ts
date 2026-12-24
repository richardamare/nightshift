/** A message is text a person adds to a run, together with the time it was saved. It is never blank. */
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Text from "@/domain/Text.ts"

export const MessageText = Text.Text.check(
  Schema.makeFilter((text) => text.trim() !== "", { expected: "text with more than white space" })
).pipe(Schema.brand("MessageText"))

export type MessageText = typeof MessageText.Type

export const Message = Schema.Struct({ text: MessageText, savedAt: Schema.DateTimeUtcFromString })

export type Message = typeof Message.Type

export class MessageBlank extends Schema.TaggedError<MessageBlank, { readonly brand: unique symbol }>()(
  "MessageBlank",
  {}
) {}

const asMessageText = Schema.decodeOption(MessageText)

/** The text of a message, unchanged, when it holds more than white space. */
export const accept = (text: Text.Text): Result.Result<MessageText, MessageBlank> =>
  Result.fromOption(asMessageText(text), () => new MessageBlank())
