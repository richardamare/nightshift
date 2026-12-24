import * as Schema from "effect/Schema"

const Named = Schema.Struct({ name: Schema.String })

export const name = (answer: unknown): string => Schema.decodeUnknownSync(Named)(answer).name
