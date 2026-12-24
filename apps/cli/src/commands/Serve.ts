/** `nightshift serve`: runs the server until the program is stopped. */
import * as Command from "effect/cli/Command"
import * as Console from "effect/Console"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Runtime from "effect/Runtime"
import type * as Sentence from "@/lib/Sentence.ts"
import * as Server from "@/server/Server.ts"
import * as Settings from "@/settings/Settings.ts"
import * as Database from "@/store/Database.ts"

/** Ends the program with exit code 1 after the sentence is printed, without a report of the error itself. */
class Failed extends Data.TaggedError("Failed") {
  override readonly [Runtime.errorReported] = false
}

/** The log goes to standard error, one line for each entry, and into the span it was written in. */
const logger = Logger.layer([Logger.withConsoleError(Logger.formatLogFmt), Logger.tracerLogger])

/** Prints what an error says to a person and ends with it. */
const say = (failure: { readonly message: Sentence.Sentence }) =>
  Console.error(failure.message).pipe(Effect.andThen(Effect.fail(new Failed())))

/**
 * What the server needs before it starts. The span ends here: a span around the whole run of the server would become
 * the parent of every request that brings no trace of its own.
 */
const prepare = Effect.gen(function* () {
  const port = yield* Settings.port
  const file = yield* Database.fileIn(yield* Settings.home)
  return { port, file }
}).pipe(Effect.withSpan("Cli.serve"))

const serve = Effect.gen(function* () {
  const { port, file } = yield* prepare
  yield* Layer.build(Server.layer(port, file))
  yield* Console.log(`Listening on http://127.0.0.1:${port}\nDatabase: ${file}`)
  return yield* Effect.never
}).pipe(Effect.scoped, Effect.catch(say), Effect.provide(logger))

export const command = Command.make("serve", {}, () => serve).pipe(
  Command.withDescription("Keep runs and answer programs on this computer until stopped.")
)
