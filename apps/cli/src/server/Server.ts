/** The server: the API over the store, behind the local guard, on 127.0.0.1. */
import * as HttpRouter from "effect/http/HttpRouter"
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder"
import * as Layer from "effect/Layer"
import * as Api from "@/api/Api.ts"
import * as Defects from "@/server/Defects.ts"
import * as Handlers from "@/server/Handlers.ts"
import * as Listener from "@/server/Listener.ts"
import * as LocalOnly from "@/server/LocalOnly.ts"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"

/** What a server on this port answers with over HTTP, on a store and a listener that are given to it. */
export const app = (port: number) =>
  HttpRouter.serve(
    Layer.mergeAll(
      HttpApiBuilder.layer(Api.Api).pipe(Layer.provide(Handlers.layer)),
      LocalOnly.layer(port),
      Defects.layer
    ),
    { disableLogger: true, disableListenLog: true }
  )

/** The server on this port, keeping everything in this database file. The file is opened before the port is. */
export const layer = (port: number, file: string) =>
  app(port).pipe(Layer.provide(Listener.layer(port)), Layer.provide(Store.layer), Layer.provide(Database.layer(file)))
