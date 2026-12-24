/**
 * Effect's Schema with the schemas that are added to it here, so a file imports one module for both. Nothing here knows
 * what a run is.
 */
import * as EffectSchema from "effect/Schema"

// oxlint-disable-next-line nightshift/namespace-import -- One module holds Effect's schemas and our own.
export * from "effect/Schema"

/**
 * Text that can be kept unchanged. A lone surrogate has no UTF-8 form, so a text that holds one would come back with
 * another character in its place.
 */
export const Text = EffectSchema.String.check(
  EffectSchema.makeFilter((text: string) => text.isWellFormed(), { expected: "text without a lone surrogate" })
).pipe(EffectSchema.brand("Text"))

export type Text = typeof Text.Type
