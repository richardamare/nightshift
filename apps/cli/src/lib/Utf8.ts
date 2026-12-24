/** Text as bytes of UTF-8, and the text that bytes are. */
import * as Option from "effect/Option"
import * as Schema from "@/lib/Schema.ts"

const encoder = new TextEncoder()

// A byte order mark stays a part of the text, and bytes that are not UTF-8 are refused instead of replaced.
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

const decoded = Option.liftThrowable((bytes: Uint8Array) => decoder.decode(bytes))

/** The size of the text in bytes. */
export const byteSize = (text: Schema.Text): number => encoder.encode(text).length

/** The text that these bytes are, with every one of them kept, or none when they are not UTF-8. */
export const decode = (bytes: Uint8Array): Option.Option<Schema.Text> =>
  Option.map(decoded(bytes), (text) => Schema.Text.make(text))
