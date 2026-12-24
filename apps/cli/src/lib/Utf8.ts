/** Text as bytes of UTF-8. */
import type * as Schema from "@/lib/Schema.ts"

const encoder = new TextEncoder()

/** The size of the text in bytes. */
export const byteSize = (text: Schema.Text): number => encoder.encode(text).length
