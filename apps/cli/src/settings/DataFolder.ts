/** The data folder, which holds the database and the causes of failures nobody foresaw. */
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

export class NotMade extends Schema.TaggedError<NotMade, { readonly brand: unique symbol }>()("DataFolderNotMade", {}) {
  override get message(): Sentence.Sentence {
    return "The data folder cannot be made, so check NIGHTSHIFT_HOME and the permissions above it."
  }
}

/**
 * Makes the folder when it is missing, readable by its owner only. A folder that is there already keeps its
 * permissions.
 */
export const make = (folder: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fileSystem) =>
    // The platform's error names the folder in its message, so it must not be the error that ends a span.
    fileSystem.makeDirectory(folder, { recursive: true, mode: 0o700 }).pipe(Effect.mapError(() => new NotMade()))
  )
