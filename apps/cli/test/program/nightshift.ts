/**
 * The real program for a test: a port and a folder of its own, a brief and files to send, a command that is run, alone or
 * in a shell, what it prints, a server that is stopped with the test, a client that sends a request exactly as it is
 * written, and something else that listens on a port.
 */
import { assert } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Sink from "effect/Sink"
import * as Stream from "effect/Stream"
import * as Net from "node:net"
import * as Repository from "../../../../lint/repository.ts"

/** The path of the program. */
export const main = Effect.gen(function* () {
  const path = yield* Path.Path
  return yield* path.fromFileUrl(new URL("../../src/main.ts", import.meta.url))
})

/** A port that nothing listened on when it was asked for. */
export const freePort = Effect.sync(() => {
  const listener = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() })
  const port = Number(listener.port)
  void listener.stop(true)
  return port
})

/** A folder that goes with the test. */
export const newFolder = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  return yield* fileSystem.realPath(yield* fileSystem.makeTempDirectoryScoped({ prefix: "nightshift-program-" }))
})

export const bytes = (text: string) => new TextEncoder().encode(text)

/** A brief that is accepted, with `Export invoices.` as the first line of its goal. */
export const brief = "# Goal\nExport invoices.\n# Done when\nThe file opens."

/** A folder for the files of a test, and a way to write one into it. */
export const files = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const folder = yield* newFolder
  const write = (name: string, content: string | Uint8Array) => {
    const file = path.join(folder, name)
    const written = typeof content === "string" ? bytes(content) : content
    return Effect.as(fileSystem.writeFile(file, written), file)
  }
  return { folder, write }
})

/** A port and a data folder of the test's own. The folder does not exist yet. */
export const settings = Effect.gen(function* () {
  const path = yield* Path.Path
  const port = yield* freePort
  const home = path.join(yield* newFolder, "data")
  return { port, home, env: { NIGHTSHIFT_PORT: String(port), NIGHTSHIFT_HOME: home } }
})

/** Each command of a test is a program of its own, so a test with many of them takes longer than most. */
export const manyPrograms = 30_000

/** How a command ends that does what it was asked and says this. */
export const printed = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" })

/**
 * The environment a program of a test is given. It passes on no port of traces or of DevTools and no data folder of the
 * shell that runs the tests, so a program writes into the folder that the test names, or into a `HOME` that goes with
 * the test.
 */
export const environment = (env: Record<string, string | undefined>) =>
  Effect.map(newFolder, (user) => ({
    HOME: user,
    NIGHTSHIFT_HOME: undefined,
    NIGHTSHIFT_TRACES_PORT: undefined,
    NIGHTSHIFT_DEVTOOLS_PORT: undefined,
    ...env
  }))

/** Runs the program in a folder of its own, with these bytes as its standard input. */
export const run = (env: Record<string, string | undefined>, args: ReadonlyArray<string>, input?: Uint8Array) =>
  Effect.gen(function* () {
    return yield* Repository.run(yield* newFolder, [yield* main, ...args], yield* environment(env), input)
  })

/**
 * Runs the program as a part of this line of Bash, in which `"$@"` stands for the program with its arguments, with these
 * bytes as the standard input of the line.
 */
export const inShell = (
  env: Record<string, string | undefined>,
  line: string,
  args: ReadonlyArray<string>,
  input?: Uint8Array
) =>
  Effect.gen(function* () {
    const command = ["bash", "-c", line, "bash", yield* main, ...args]
    return yield* Repository.run(yield* newFolder, command, yield* environment(env), input)
  })

/**
 * What `run show` printed, cut at the line before each message: the brief, then the text of each message. No text of a
 * test holds such a line.
 */
export const shownParts = (stdout: string) =>
  stdout.split(/\n--- message, \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z ---\n/)

/** Runs the program where it fails and checks that all it says is this sentence, on standard error, with exit code 1. */
export const fails = (
  env: Record<string, string | undefined>,
  args: ReadonlyArray<string>,
  sentence: string,
  input?: Uint8Array
) =>
  Effect.gen(function* () {
    assert.deepStrictEqual(yield* run(env, args, input), { exitCode: 1, stdout: "", stderr: `${sentence}\n` })
  })

/** A whole answer over HTTP, for something that answers in the place of a server. Its body is ASCII. */
export const answer = (status: string, type: string, body: string) =>
  [`HTTP/1.1 ${status}`, `content-type: ${type}`, `content-length: ${body.length}`, "connection: close", "", body].join(
    "\r\n"
  )

/**
 * Something that is no Nightshift server, on a port of its own, which does this with each request until the scope
 * closes.
 */
export const listening = (onRequest: (socket: Net.Socket) => void) =>
  Effect.gen(function* () {
    const port = yield* freePort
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

/**
 * Starts a server and waits for the two lines that say where it listens. `stop` sends it a signal, as Ctrl-C does with
 * `SIGINT`, and gives how it ended, what it wrote to standard output after those two lines and all it wrote to standard
 * error. A server that was not stopped is killed when the test ends, whether the test passed or not.
 */
export const start = (options: {
  readonly env: Record<string, string | undefined>
  readonly folder?: string
  readonly command?: ReadonlyArray<string>
}) =>
  Effect.gen(function* () {
    const [program = yield* main, ...args] = options.command ?? []
    const child = yield* ChildProcess.make(program, options.command === undefined ? ["serve"] : args, {
      ...(options.folder === undefined ? {} : { cwd: options.folder }),
      env: yield* environment(options.env),
      extendEnv: true,
      forceKillAfter: "3 seconds"
    })
    const errors = yield* child.stderr.pipe(Stream.decodeText, Stream.mkString, Effect.forkScoped)
    const [opening, further] = yield* child.stdout.pipe(
      Stream.decodeText,
      Stream.splitLines,
      Stream.peel(Sink.take<string>(2))
    )
    const rest = yield* further.pipe(
      Stream.map((line) => `${line}\n`),
      Stream.mkString,
      Effect.forkScoped
    )
    if (opening.length < 2) return yield* Effect.die(new Error(`did not start: ${yield* Fiber.join(errors)}`))
    /** Ends the server as `kill -9` does, which gives it no chance to finish anything, and waits for its end. */
    const kill = child.kill({ killSignal: "SIGKILL" })
    const stop = (signal: "SIGINT" | "SIGTERM" = "SIGTERM") =>
      Effect.gen(function* () {
        yield* child.kill({ killSignal: signal, forceKillAfter: "3 seconds" })
        const exitCode = yield* child.exitCode
        return { exitCode, stdout: yield* Fiber.join(rest), stderr: yield* Fiber.join(errors) }
      })
    return { printed: opening, stop, kill }
  })

/** What is sent to a server. A header given as `undefined` is left out, `Host` included. */
export type Request = {
  readonly method?: string
  readonly path: string
  readonly headers?: Record<string, string | undefined>
  /** Sent as JSON. */
  readonly body?: string
  readonly version?: "1.0" | "1.1"
}

/** A request that sends the value as JSON. */
export const posting = (path: string, body: unknown): Request => ({ method: "POST", path, body: JSON.stringify(body) })

/** Writes the request over a connection of its own and gives the status and the body of the answer. */
export const send = (port: number, { method = "GET", path, headers, body = "", version = "1.1" }: Request) => {
  const written = {
    host: `127.0.0.1:${port}`,
    connection: "close",
    "content-type": "application/json",
    "content-length": String(Buffer.byteLength(body)),
    ...headers
  }
  const lines = Object.entries(written).flatMap(([name, value]) => (value === undefined ? [] : [`${name}: ${value}`]))
  return Effect.callback<{ readonly status: number; readonly body: string }, Error>((resume) => {
    const socket = Net.connect(port, "127.0.0.1", () => {
      socket.write([`${method} ${path} HTTP/${version}`, ...lines, "", body].join("\r\n"))
    })
    socket.setEncoding("utf8")
    let received = ""
    socket.on("data", (chunk) => {
      received += String(chunk)
    })
    socket.on("error", (error) => resume(Effect.fail(error)))
    socket.on("end", () => {
      const end = received.indexOf("\r\n\r\n")
      resume(Effect.succeed({ status: Number(received.split(" ")[1]), body: received.slice(end + 4) }))
    })
    return Effect.sync(() => socket.destroy())
  })
}
