/** The two settings. Both come from the environment, and nothing else sets them. */
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

/** The ports that can be set. */
const ports = { minimum: 1024, maximum: 65535 } as const

/** A setting whose value cannot be used. */
export class SettingWrong extends Schema.TaggedError<SettingWrong, { readonly brand: unique symbol }>()(
  "SettingWrong",
  { setting: Schema.Literals(["NIGHTSHIFT_PORT", "NIGHTSHIFT_HOME"]) }
) {
  override get message(): Sentence.Sentence {
    return this.setting === "NIGHTSHIFT_PORT"
      ? `NIGHTSHIFT_PORT must be a whole number from ${ports.minimum} to ${ports.maximum}.`
      : "Set NIGHTSHIFT_HOME to the data folder, because HOME is not set."
  }
}

/** The port of the server: `NIGHTSHIFT_PORT`, or 4747. */
export const port = Config.schema(Schema.Int.check(Schema.isBetween(ports)), "NIGHTSHIFT_PORT").pipe(
  Config.withDefault(4747),
  Effect.mapError(() => new SettingWrong({ setting: "NIGHTSHIFT_PORT" }))
)

/**
 * The data folder as an absolute path: `NIGHTSHIFT_HOME`, or `.nightshift` in the folder that `HOME` names. A variable
 * that is empty counts as not set.
 */
export const home = Effect.gen(function* () {
  const path = yield* Path.Path
  const set = yield* Config.option(Config.String("NIGHTSHIFT_HOME"))
  const folder = yield* Option.match(set, {
    onNone: () => Effect.map(Config.String("HOME"), (user) => path.join(user, ".nightshift")),
    onSome: Effect.succeed
  })
  return path.resolve(folder)
}).pipe(Effect.mapError(() => new SettingWrong({ setting: "NIGHTSHIFT_HOME" })))
