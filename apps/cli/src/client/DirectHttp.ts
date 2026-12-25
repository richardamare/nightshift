/**
 * The HTTP client for what is sent to this computer. It connects itself: a proxy that the environment names would be
 * given everything that is sent, and a redirect would send it where the answer says.
 */
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import * as Layer from "effect/Layer"

const directly: BunFetchRequestInit = { proxy: false, redirect: "error" }

export const layer = FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, directly)))
