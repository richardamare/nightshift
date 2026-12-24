/**
 * Text that can be kept unchanged. A lone surrogate has no UTF-8 form, so a text that holds one would come back with
 * another character in its place.
 */
import * as Schema from "effect/Schema"

export const Text = Schema.String.check(
  Schema.makeFilter((text: string) => text.isWellFormed(), { expected: "text without a lone surrogate" })
).pipe(Schema.brand("Text"))

export type Text = typeof Text.Type

const utf8 = new TextEncoder()

/** The size of the text in bytes of UTF-8. */
export const byteSize = (text: Text): number => utf8.encode(text).length
