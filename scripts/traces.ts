/**
 * Starts, stops and removes what shows the traces of Nightshift: the containers of observability/compose.yaml. A start
 * can be repeated, and takes up a changed file of that folder. A stop keeps the data and a removal deletes it.
 *
 * Usage: bun run traces:start, traces:stop or traces:remove
 */
import * as BunShell from "bun"

const composeFile = `${import.meta.dir}/../observability/compose.yaml`

// The shell may hold the project name of other work, whose volumes a removal must not reach. Only a name of Nightshift's
// own replaces the usual one.
const shellProject = process.env["COMPOSE_PROJECT_NAME"] ?? ""
const taken = shellProject.startsWith("nightshift-")
const project = taken ? shellProject : "nightshift-traces"

const actions = {
  // The containers are made anew, because Compose does not see that the content of a mounted file changed.
  start: ["up", "--detach", "--wait", "--force-recreate"],
  stop: ["stop"],
  remove: ["down", "--volumes"]
}

const fail: (sentence: string) => never = (sentence) => {
  console.error(sentence)
  process.exit(1)
}

const succeeds = async (command: BunShell.$.ShellPromise): Promise<boolean> =>
  (await command.quiet().nothrow()).exitCode === 0

const action = Object.entries(actions).find(([name]) => name === Bun.argv[2])
if (action === undefined) fail("Usage: bun scripts/traces.ts <start|stop|remove>")
const [name, args] = action

if (Bun.which("docker") === null) fail("Docker is not installed.")
if (!(await succeeds(BunShell.$`docker compose version`))) fail("Docker Compose is not installed.")
if (!(await succeeds(BunShell.$`docker info`))) fail("Docker does not run. Start it and try again.")

if (shellProject !== "" && !taken) {
  console.log(`COMPOSE_PROJECT_NAME does not start with nightshift-, so this is about the usual project, ${project}.`)
}
if (name === "start") console.log("Starting Jaeger, Prometheus and Grafana. The first start downloads their images.")
const result = await BunShell.$`docker compose --project-name ${project} --file ${composeFile} ${args}`
  .quiet()
  .nothrow()
if (result.exitCode !== 0) {
  const output = result.stderr.toString()
  // What Docker says of a port it cannot have, from another container or from another program.
  const port = /127\.0\.0\.1:(\d+)[^\n]*(?:already allocated|address already in use)/.exec(output)
  fail(port === null ? output : `Another program has port ${port[1]} of this computer. Stop it and try again.`)
}

if (name === "start") {
  console.log("The dashboard, in Grafana: http://127.0.0.1:4748/d/nightshift")
  console.log("The traces, in Jaeger:     http://127.0.0.1:16686")
  console.log("Set NIGHTSHIFT_TRACES_PORT=4318 for the server and for each command to send traces there.")
}
