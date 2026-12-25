/**
 * Records the cause of a defect that no handler caught, such as one while a request is read or an answer is written,
 * which is answered with a bare 500.
 */
import * as Effect from "effect/Effect"
import * as HttpRouter from "effect/http/HttpRouter"
import * as HttpServerError from "effect/http/HttpServerError"
import * as Unforeseen from "@/failure/Unforeseen.ts"

export const layer = HttpRouter.middleware(
  (app) =>
    Effect.tapCause(app, (cause) =>
      // A request that cannot be read into the endpoint's schema is a defect too, and it is answered as the fault of
      // the request.
      Effect.flatMap(HttpServerError.causeResponse(cause), ([{ status }]) =>
        status >= 500 ? Unforeseen.record(cause) : Effect.void
      )
    ),
  { global: true }
)
