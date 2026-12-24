/**
 * `nightshift run`: sends briefs and messages to the server and reads runs back. A command reads what it is given into
 * the types of the domain before it asks the client.
 */
import * as Array from "effect/Array"
import * as Argument from "effect/cli/Argument"
import * as Command from "effect/cli/Command"
import * as Flag from "effect/cli/Flag"
import * as Console from "effect/Console"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import type * as PlatformError from "effect/PlatformError"
import * as Predicate from "effect/Predicate"
import * as Stdio from "effect/Stdio"
import * as Stream from "effect/Stream"
import * as Client from "@/client/Client.ts"
import * as Input from "@/commands/Input.ts"
import * as Message from "@/domain/Message.ts"
import * as Run from "@/domain/Run.ts"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"
import * as Utf8 from "@/lib/Utf8.ts"

class TextOrFile extends Schema.TaggedError<TextOrFile, { readonly brand: unique symbol }>()("TextOrFile", {}) {
  override get message(): Sentence.Sentence {
    return "Give the message either as a text or with --file, one of the two."
  }
}

/** The text of a message, from the argument or from the file that `--file` names, where `-` is standard input. */
const given = Effect.fnUntraced(function* (text: Option.Option<string>, file: Option.Option<string>) {
  if (Option.isSome(text) && Option.isNone(file)) return yield* Input.argument(text.value)
  if (Option.isNone(text) && Option.isSome(file)) {
    return yield* file.value === "-" ? Input.standardInput : Input.file(file.value)
  }
  return yield* new TextOrFile()
})

const create = Effect.fn("Cli.create")(
  function* (path: string) {
    const brief = yield* Input.file(path)
    yield* Effect.annotateCurrentSpan({ byteSize: Utf8.byteSize(brief) })
    const client = yield* Client.Client
    const id = yield* client
      .create(brief)
      .pipe(Effect.tapErrorTag("BriefIncomplete", ({ sections }) => Effect.annotateCurrentSpan({ sections })))
    yield* Effect.annotateCurrentSpan({ runId: id })
    yield* Console.log(String(id))
  },
  Effect.provide(Client.layer),
  Unforeseen.instead
)

const message = Effect.fn("Cli.message")(
  function* (typed: string, text: Option.Option<string>, file: Option.Option<string>) {
    const id = yield* Effect.fromResult(Run.parseId(typed))
    yield* Effect.annotateCurrentSpan({ runId: id })
    const accepted = yield* Effect.fromResult(Message.accept(yield* given(text, file)))
    yield* Effect.annotateCurrentSpan({ byteSize: Utf8.byteSize(accepted) })
    const client = yield* Client.Client
    yield* client.addMessage(id, accepted)
    yield* Console.log("Saved.")
  },
  Effect.provide(Client.layer),
  Unforeseen.instead
)

/** The brief as it was written, and each message after a line that says when it was saved. */
const written = ({ brief, messages }: Run.Run): string =>
  [brief, ...messages.map(({ savedAt, text }) => `--- message, ${DateTime.formatIso(savedAt)} ---\n${text}`)].join("\n")

/** Whether a write failed because what reads the output has stopped, as `head` does after the lines it wanted. */
const readerStopped = ({ cause }: PlatformError.PlatformError) =>
  Predicate.hasProperty(cause, "code") && cause.code === "EPIPE"

const show = Effect.fn("Cli.show")(
  function* (typed: string) {
    const id = yield* Effect.fromResult(Run.parseId(typed))
    yield* Effect.annotateCurrentSpan({ runId: id })
    const client = yield* Client.Client
    const run = yield* client.show(id)
    yield* Effect.annotateCurrentSpan({ messageCount: run.messages.length })
    const stdio = yield* Stdio.Stdio
    // Written to the stream itself, because the console would add a line break of its own.
    yield* Stream.make(written(run)).pipe(
      Stream.run(stdio.stdout()),
      Effect.catchIf(readerStopped, () => Effect.void),
      Effect.orDie
    )
  },
  Effect.provide(Client.layer),
  Unforeseen.instead
)

const listed = ({ id, createdAt, goal }: Run.Summary): string =>
  [String(id), DateTime.formatIso(createdAt), ...Option.toArray(goal)].join("  ")

const list = Effect.fn("Cli.list")(
  function* () {
    const client = yield* Client.Client
    const runs = yield* client.list
    yield* Console.log(
      Array.match(runs, { onEmpty: () => "No runs yet.", onNonEmpty: (found) => found.map(listed).join("\n") })
    )
  },
  Effect.provide(Client.layer),
  Unforeseen.instead
)

const id = Argument.String("id").pipe(Argument.withDescription("The id of the run."))

export const command = Command.make("run").pipe(
  Command.withDescription("Send briefs and messages to the server and read runs back."),
  Command.withSubcommands([
    Command.make(
      "create",
      { file: Argument.String("file").pipe(Argument.withDescription("The Markdown file of the brief.")) },
      ({ file }) => create(file)
    ).pipe(Command.withDescription("Make a run from a brief and print its id.")),
    Command.make(
      "message",
      {
        id,
        text: Argument.String("text").pipe(
          Argument.withDescription(
            "The message. Put -- before one that starts with a dash, and send a long or unusual one with --file."
          ),
          Argument.optional
        ),
        file: Flag.String("file").pipe(
          Flag.withDescription("A file that holds the message, or - for standard input."),
          Flag.optional
        )
      },
      (input) => message(input.id, input.text, input.file)
    ).pipe(Command.withDescription("Add a message to a run.")),
    Command.make("show", { id }, (input) => show(input.id)).pipe(
      Command.withDescription("Print the brief of a run as it was written, then its messages.")
    ),
    Command.make("list", {}, () => list()).pipe(Command.withDescription("List the runs, the newest first."))
  ])
)
