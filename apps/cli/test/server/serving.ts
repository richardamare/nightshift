/** The server of a test, on a store that the test gives it, and a store that has nothing but defects. */
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Listener from "@/server/Listener.ts"
import * as Server from "@/server/Server.ts"
import * as Store from "@/store/Store.ts"
import * as Nightshift from "../program/nightshift.ts"

/** Serves what the server answers with over this store until the scope closes, and gives the port. */
export const serving = <E, R>(store: Layer.Layer<Store.Store, E, R>) =>
  Effect.gen(function* () {
    const port = yield* Nightshift.freePort
    yield* Layer.build(Server.app(port).pipe(Layer.provide(store), Layer.provide(Listener.layer(port))))
    return port
  })

/** A store that dies with this defect in every operation, which the real one has no way to have on purpose. */
export const broken = (defect: unknown) => {
  const dies = Effect.die(defect)
  return Layer.succeed(Store.Store, { create: () => dies, addMessage: () => dies, show: () => dies, list: dies })
}
