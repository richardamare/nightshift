/** The settings. Each comes from the environment, and nothing else sets one. */
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

/** The ports that can be set. */
const ports = { minimum: 1024, maximum: 65535 } as const

/** A setting whose value cannot be used. */
export class Wrong extends Schema.TaggedError<Wrong, { readonly brand: unique symbol }>()("SettingWrong", {
  setting: Schema.Literals(["NIGHTSHIFT_PORT", "NIGHTSHIFT_HOME", "NIGHTSHIFT_TRACES_PORT", "NIGHTSHIFT_DEVTOOLS_PORT"])
}) {
  override get message(): Sentence.Sentence {
    return this.setting === "NIGHTSHIFT_HOME"
      ? "Set NIGHTSHIFT_HOME to the data folder, because HOME is not set."
      : `${this.setting} must be a whole number from ${ports.minimum} to ${ports.maximum}.`
  }
}

/** A port on 127.0.0.1 that the environment names. */
const portIn = (name: string) => Config.schema(Schema.Int.check(Schema.isBetween(ports)), name)

/** The port of the server: `NIGHTSHIFT_PORT`, or 4747. */
export const port = portIn("NIGHTSHIFT_PORT").pipe(
  Config.withDefault(4747),
  Effect.mapError(() => new Wrong({ setting: "NIGHTSHIFT_PORT" }))
)

/** A port that something is sent to only when it is set. A variable that is empty counts as not set. */
const optionalPort = (setting: "NIGHTSHIFT_TRACES_PORT" | "NIGHTSHIFT_DEVTOOLS_PORT") =>
  Config.option(portIn(setting)).pipe(Effect.mapError(() => new Wrong({ setting })))

/** The port that takes traces: `NIGHTSHIFT_TRACES_PORT`, or none. */
export const tracesPort = optionalPort("NIGHTSHIFT_TRACES_PORT")

/** The port of Effect DevTools: `NIGHTSHIFT_DEVTOOLS_PORT`, or none. */
export const devtoolsPort = optionalPort("NIGHTSHIFT_DEVTOOLS_PORT")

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
}).pipe(Effect.mapError(() => new Wrong({ setting: "NIGHTSHIFT_HOME" })))
