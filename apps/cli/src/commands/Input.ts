/**
 * What a command is given to send: an argument, or the bytes of a file or of standard input. Each becomes a text that
 * is kept unchanged, or is refused.
 */
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import type * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Stdio from "effect/Stdio"
import * as Stream from "effect/Stream"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"
import * as Utf8 from "@/lib/Utf8.ts"

export class Unreadable extends Schema.TaggedError<Unreadable, { readonly brand: unique symbol }>()("Unreadable", {}) {
  override get message(): Sentence.Sentence {
    return "The file cannot be read, so check its path."
  }
}

export class NotUtf8 extends Schema.TaggedError<NotUtf8, { readonly brand: unique symbol }>()("NotUtf8", {}) {
  override get message(): Sentence.Sentence {
    return "The text is not valid UTF-8, so it cannot be kept unchanged: save it as UTF-8 and send it again."
  }
}

export class ReplacedBytes extends Schema.TaggedError<ReplacedBytes, { readonly brand: unique symbol }>()(
  "ReplacedBytes",
  {}
) {
  override get message(): Sentence.Sentence {
    return "The argument holds U+FFFD, which takes the place of bytes that are not UTF-8, so send the text with --file."
  }
}

class InputUnreadable extends Schema.TaggedError<InputUnreadable, { readonly brand: unique symbol }>()(
  "InputUnreadable",
  {}
) {
  override get message(): Sentence.Sentence {
    return "Standard input cannot be read, so pipe the text into it or redirect a file into it."
  }
}

const kept = (text: Option.Option<Schema.Text>) => Effect.mapError(Effect.fromOption(text), () => new NotUtf8())

const asText = Schema.decodeOption(Schema.Text)

/**
 * The text of an argument. Bun puts U+FFFD in the place of bytes that are not UTF-8 before the program sees them, so an
 * argument that holds it need not be what was typed.
 */
export const argument = (typed: string) =>
  typed.includes("\uFFFD") ? Effect.fail(new ReplacedBytes()) : kept(asText(typed))

export const file = (path: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    // The platform's error names the path in its message, so it must not be the error that ends a span.
    const bytes = yield* fileSystem.readFile(path).pipe(Effect.mapError(() => new Unreadable()))
    return yield* kept(Utf8.decode(bytes))
  })

/** All of standard input, up to its end. One that is closed has ended already. */
export const standardInput = Effect.gen(function* () {
  const stdio = yield* Stdio.Stdio
  const bytes = yield* stdio.stdin.pipe(
    Stream.mkUint8Array,
    Effect.mapError(() => new InputUnreadable()),
    // Bun throws, in place of an error of the stream, when the input is a folder. What it throws has the system's code.
    Effect.catchDefect((defect) =>
      Predicate.hasProperty(defect, "code") ? Effect.fail(new InputUnreadable()) : Effect.die(defect)
    )
  )
  return yield* kept(Utf8.decode(bytes))
})
