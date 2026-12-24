import * as Drizzle from "drizzle-orm" // expect: eslint(no-restricted-imports)
import * as Effect from "effect/Effect" // expect: eslint(no-restricted-imports)
import * as Schema from "effect/Schema" // expect: eslint(no-restricted-imports)
import * as Marked from "marked" // expect: eslint(no-restricted-imports)
import * as Domain from "@/domain/sibling.accepted.ts" // expect: eslint(no-restricted-imports)

export const used = [Drizzle, Effect, Schema, Marked, Domain]
