/**
 * The HTTP API, which the server implements and a client calls. What is sent and answered is described by the schemas
 * of the domain, and each error of the domain gets its status here. A text that is sent holds no lone surrogate, because
 * it could not be stored unchanged.
 */
import * as Schema from "effect/Schema"
import * as HttpApi from "effect/http-api/HttpApi"
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint"
import * as HttpApiGroup from "effect/http-api/HttpApiGroup"
import * as HttpApiSchema from "effect/http-api/HttpApiSchema"
import * as Brief from "../domain/Brief.ts"
import * as Message from "../domain/Message.ts"
import * as Run from "../domain/Run.ts"
import * as RunId from "../domain/RunId.ts"
import * as Text from "../domain/Text.ts"

/** The server could not read or write its database. Why is in the server's own log and not in the answer. */
export class StoreFailed extends Schema.TaggedError<StoreFailed, { readonly brand: unique symbol }>()(
  "StoreFailed",
  {},
  { httpApiStatus: 500 }
) {}

/** The id of a run as it is written in a path. The server reads it, so that any other spelling finds no run. */
const params = { id: Schema.String }

const runNotFound = RunId.RunNotFound.pipe(HttpApiSchema.status(404))

const runs = HttpApiGroup.make("runs").add(
  HttpApiEndpoint.post("create", "/runs", {
    payload: Schema.Struct({ brief: Text.Text }),
    success: Schema.Struct({ id: RunId.RunId }).pipe(HttpApiSchema.status(201)),
    error: [Brief.BriefIncomplete.pipe(HttpApiSchema.status(422)), StoreFailed]
  }),
  HttpApiEndpoint.get("list", "/runs", {
    success: Schema.Array(Run.RunSummary),
    error: StoreFailed
  }),
  HttpApiEndpoint.get("show", "/runs/:id", {
    params,
    success: Run.RunFields,
    error: [runNotFound, StoreFailed]
  }),
  HttpApiEndpoint.post("addMessage", "/runs/:id/messages", {
    params,
    payload: Schema.Struct({ text: Text.Text }),
    success: HttpApiSchema.Created,
    error: [runNotFound, Message.MessageBlank.pipe(HttpApiSchema.status(422)), StoreFailed]
  })
)

export class Api extends HttpApi.make("nightshift").add(runs) {}
