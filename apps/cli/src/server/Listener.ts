/** The HTTP server on 127.0.0.1. */
import * as BunHttpServer from "@effect/platform-bun/BunHttpServer"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Predicate from "effect/Predicate"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

export class PortInUse extends Schema.TaggedError<PortInUse, { readonly brand: unique symbol }>()("PortInUse", {
  port: Schema.Int
}) {
  override get message(): Sentence.Sentence {
    return `Port ${this.port} is in use, so stop what listens on it or set NIGHTSHIFT_PORT to another.`
  }
}

/**
 * The listener on this port. Bun throws when the port is taken, and that one defect becomes an error. The errors the
 * platform declares are about looking up a host name and about reading back the address it listens on. A host that is
 * written as an address needs no lookup and reads back as one, so they stay defects.
 */
export const layer = (port: number) =>
  Layer.effectContext(
    Layer.build(BunHttpServer.layer({ hostname: "127.0.0.1", port })).pipe(
      Effect.orDie,
      Effect.catchDefect((defect) =>
        Predicate.hasProperty(defect, "code") && defect.code === "EADDRINUSE"
          ? Effect.fail(new PortInUse({ port }))
          : Effect.die(defect)
      )
    )
  )
