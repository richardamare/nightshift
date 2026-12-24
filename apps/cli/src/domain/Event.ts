/** What happened to a run. Everything known about a run is in its events. */
import * as Schema from "@/lib/Schema.ts"
import * as Brief from "@/domain/Brief.ts"
import * as Message from "@/domain/Message.ts"
import * as RunId from "@/domain/RunId.ts"

const happened = { runId: RunId.RunId, at: Schema.DateTimeUtcFromString }

export const RunCreated = Schema.Struct({ kind: Schema.Literal("run_created"), ...happened, brief: Brief.Brief })

export type RunCreated = typeof RunCreated.Type

const MessageAdded = Schema.Struct({ kind: Schema.Literal("message_added"), ...happened, text: Message.MessageText })

export const Event = Schema.Union([RunCreated, MessageAdded])

export type Event = typeof Event.Type
