import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as TestClock from "effect/testing/TestClock"
import * as Net from "node:net"
import * as Client from "@/client/Client.ts"
import * as Message from "@/domain/Message.ts"
import * as Run from "@/domain/Run.ts"
import * as Schema from "@/lib/Schema.ts"
import * as Nightshift from "../program/nightshift.ts"

const noServer = `No server is running, so start one with "nightshift serve", or set NIGHTSHIFT_PORT to the port of yours.`

const broke = "The connection to the server broke or no answer came in 30 seconds"

const unread = `${broke}, so try again.`

const unsaved = (look: string) => `${broke}, so it may be saved: look with "${look}" before you send it again.`

const foreign =
  "The answer is not from a Nightshift server of this version, so check what listens on the port of NIGHTSHIFT_PORT."

const id = Run.Id.make(7)

/** One request, of which a test reads only how it failed. */
type Request = (client: Client.Client["Service"]) => Effect.Effect<void, { readonly message: string }>

const create: Request = (client) => client.create(Schema.Text.make("# Goal\nx\n# Done when\ny")).pipe(Effect.asVoid)

const addMessage: Request = (client) => client.addMessage(id, Message.Text.make("x"))

const show: Request = (client) => client.show(id).pipe(Effect.asVoid)

const list: Request = (client) => client.list.pipe(Effect.asVoid)

const everything = [create, addMessage, show, list]

/** What a client says about each of these requests, all of which fail, to whatever listens on the port. */
const asking = (port: number, requests = everything) =>
  Effect.gen(function* () {
    const client = yield* Client.Client
    return yield* Effect.forEach(requests, (request) =>
      Effect.flip(request(client)).pipe(Effect.map(({ message }) => message))
    )
  }).pipe(
    Effect.provide(Client.layer),
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown({ NIGHTSHIFT_PORT: String(port) }))
  )

/** Something else on a port of its own, which does this with each request until the scope closes. */
const listening = (onRequest: (socket: Net.Socket) => void) =>
  Effect.gen(function* () {
    const port = yield* Nightshift.freePort
    const sockets: Array<Net.Socket> = []
    const server = Net.createServer((socket) => {
      sockets.push(socket)
      socket.on("error", () => socket.destroy())
      socket.once("data", () => onRequest(socket))
    })
    yield* Effect.acquireRelease(
      Effect.callback<void>((resume) => {
        server.listen(port, "127.0.0.1", () => resume(Effect.void))
      }),
      () =>
        Effect.sync(() => {
          server.close()
          for (const socket of sockets) socket.destroy()
        })
    )
    return port
  })

/** Sends the start of an answer and ends the connection before the rest of it. */
const cut = (status: string) => (socket: Net.Socket) =>
  socket.end(`HTTP/1.1 ${status}\r\ncontent-type: application/json\r\ncontent-length: 99\r\n\r\n{`)

const answer = (status: string, type: string, body: string) =>
  [`HTTP/1.1 ${status}`, `content-type: ${type}`, `content-length: ${body.length}`, "connection: close", "", body].join(
    "\r\n"
  )

layer(BunServices.layer)("a request that fails on the way", (it) => {
  it.effect("says that no server runs when nothing listens", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* asking(yield* Nightshift.freePort), [noServer, noServer, noServer, noServer])
    })
  )

  it.effect("says which command shows what was sent when the connection breaks", () =>
    Effect.gen(function* () {
      const port = yield* listening((socket) => socket.destroy())

      assert.deepStrictEqual(yield* asking(port), [
        unsaved("nightshift run list"),
        unsaved("nightshift run show 7"),
        unread,
        unread
      ])
    })
  )

  it.effect("says the same when an answer breaks off in the middle", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* asking(yield* listening(cut("201 Created")), [create]), [
        unsaved("nightshift run list")
      ])
      assert.deepStrictEqual(yield* asking(yield* listening(cut("200 OK")), [show, list]), [unread, unread])
    })
  )

  it.effect("waits 30 seconds for an answer and no longer", () =>
    Effect.gen(function* () {
      const reached = yield* Deferred.make<void>()
      const port = yield* listening(() => Deferred.doneUnsafe(reached, Effect.void))
      const asked = yield* Effect.forkChild(asking(port, [list]))
      yield* Deferred.await(reached)

      yield* TestClock.adjust("29999 millis")
      assert.isUndefined(asked.pollUnsafe())
      yield* TestClock.adjust("1 millis")
      assert.deepStrictEqual(yield* Fiber.join(asked), [unread])
    })
  )

  it.effect.each([
    ["a page", answer("200 OK", "text/html", "<p>Hello.</p>")],
    ["another status", answer("404 Not Found", "text/plain", "no")],
    ["another shape", answer("200 OK", "application/json", `{"hello":1}`)],
    ["another error", answer("500 Internal Server Error", "application/json", `{"hello":1}`)],
    ["a redirect", answer("302 Found\r\nlocation: http://127.0.0.1:1/", "text/plain", "")],
    ["no HTTP at all", "hello\r\n\r\n"]
  ] as const)("says that it is no Nightshift server when the answer is %s", ([, written]) =>
    Effect.gen(function* () {
      const port = yield* listening((socket) => socket.end(written))

      assert.deepStrictEqual(yield* asking(port), [foreign, foreign, foreign, foreign])
    })
  )
})
