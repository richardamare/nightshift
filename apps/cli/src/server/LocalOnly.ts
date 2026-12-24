/**
 * Lets through only a program on this computer. The request names the server by its address in `Host`, so a web page
 * whose name was pointed at 127.0.0.1 is refused. It also has neither an `Origin` nor a `Sec-Fetch-Site` header, which
 * a browser adds to what a page asks for. No page is a caller of this server, so no origin is allowed, `null` included.
 */
import * as Effect from "effect/Effect"
import * as Headers from "effect/http/Headers"
import * as HttpRouter from "effect/http/HttpRouter"
import * as HttpServerRequest from "effect/http/HttpServerRequest"
import * as HttpServerResponse from "effect/http/HttpServerResponse"
import * as Option from "effect/Option"

const browserHeaders = ["origin", "sec-fetch-site"]

/** The guard of a server on this port. It stands before routing, so an unknown path and `OPTIONS` meet it too. */
export const layer = (port: number) =>
  HttpRouter.middleware(
    (app) =>
      Effect.flatMap(HttpServerRequest.HttpServerRequest, ({ headers }) =>
        Option.contains(Headers.get(headers, "host"), `127.0.0.1:${port}`) &&
        !browserHeaders.some((name) => Headers.has(headers, name))
          ? app
          : Effect.succeed(HttpServerResponse.empty({ status: 403 }))
      ),
    { global: true }
  )
