/** The `nightshift` program: its commands, and the one place that tells a person why one of them failed. */
import * as CliError from "effect/cli/CliError"
import * as Command from "effect/cli/Command"
import * as Console from "effect/Console"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import * as Runtime from "effect/Runtime"
import * as Package from "../../package.json"
import * as Run from "@/commands/Run.ts"
import * as Serve from "@/commands/Serve.ts"
import * as FailureLog from "@/failure/FailureLog.ts"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import type * as Sentence from "@/lib/Sentence.ts"
import * as Telemetry from "@/telemetry/Telemetry.ts"

const nightshift = Command.make("nightshift").pipe(
  Command.withDescription("Run long AI coding work."),
  Command.withSubcommands([Serve.command, Run.command]),
  // Around the work of a command and not around the program, so that help is printed whatever the settings say.
  Command.provide(Telemetry.layer)
)

/** Ends the program with exit code 1, without a report of the error itself. */
class Failed extends Data.TaggedError("Failed") {
  override readonly [Runtime.errorReported] = false
}

/** Prints what an error says to a person, on standard error, and ends with it. */
const say = (failure: { readonly message: Sentence.Sentence }) =>
  Console.error(failure.message).pipe(Effect.andThen(Effect.fail(new Failed())))

export const run = Command.run(nightshift, { version: Package.version }).pipe(
  Unforeseen.instead,
  // A mistake on the command line has been answered with the help of the command already, so it passes by.
  Effect.catchFilter((failure) => (CliError.isCliError(failure) ? Result.fail(failure) : Result.succeed(failure)), say),
  Effect.catchDefect(() => say(new Unforeseen.Unforeseen())),
  Effect.provide(FailureLog.layer)
)
