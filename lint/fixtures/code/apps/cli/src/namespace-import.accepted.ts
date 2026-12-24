import * as Effect from "effect/Effect"
import type * as Option from "effect/Option"
import * as Package from "../package.json"

export const version = Package.version

export const succeed = (value: Option.Option<string>) => Effect.succeed(value)
