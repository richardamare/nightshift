# Nightshift

Nightshift is a server that runs long AI coding work from a plan to a merged pull request. You agree on the plan and answer the questions that need a person. The server keeps the work moving between those moments, across several projects and computers, and nothing is lost when an agent, a laptop, or the server itself stops.

**Status: early.** What runs today is a first small step: a server on your own computer that keeps briefs and messages, the commands that send them to it and read them back, and [traces and a dashboard](#see-what-happened) of what they did. No agents run yet. Everything else described here is design only.

## Try it

This takes about two minutes. You need [Bun](https://bun.sh) 1.5.0. A brief is the Markdown text that asks for a piece of work. Run the commands in the root of the repository, in one terminal.

Install, and make a folder for this trial, so that your own data is left alone:

```sh
bun install
demo="$(mktemp -d)"
export NIGHTSHIFT_HOME="$demo/data"
```

Write a brief. It needs text under `Goal` and under `Done when`; the other sections are up to you.

```sh
cat > "$demo/brief.md" <<'END'
# Goal
Export the list of books as a CSV file.

# Read first
The page that shows the list.

# Limits
Do not change how the books are stored.

# Done when
The file opens in a spreadsheet and has one row for each book.

# Report
What changed and how you checked it.
END
```

Start the server and keep its process id. Go on when it says `Listening on`.

```sh
apps/cli/src/main.ts serve &
server=$!
```

Send the brief and a message:

```sh
apps/cli/src/main.ts run create "$demo/brief.md"
apps/cli/src/main.ts run message 1 "Put the newest book first."
```

The first command prints `1`, the id of the run, and the second `Saved.`

Now kill the server without warning and start it again. Go on when it says `Listening on` once more.

```sh
kill -9 $server
apps/cli/src/main.ts serve &
server=$!
```

Read everything back:

```sh
apps/cli/src/main.ts run list
apps/cli/src/main.ts run show 1
```

`run list` prints one line for each run. `run show` prints the brief as you wrote it, then the message after a line with the time it was saved. It adds no line break of its own at the end.

Stop the server and remove the trial:

```sh
kill $server
unset NIGHTSHIFT_HOME
rm -r "$demo"
```

`apps/cli/src/main.ts` is the program. `bun run --silent nightshift serve` starts it too, but then `$!` is the process id of Bun and not of the server. `apps/cli/src/main.ts run message --help` shows how to send a message from a file.

There is no sign-in yet. [Security](docs/SECURITY.md#the-server-that-exists) says who can read and write your runs.

### Settings

Each setting comes from the environment. The server reads all four. A command reads them too, `NIGHTSHIFT_HOME` only to write [`failures.log`](docs/DESIGN.md#when-something-goes-wrong).

| Variable                   | Default         | What it sets                                                                   |
| -------------------------- | --------------- | ------------------------------------------------------------------------------ |
| `NIGHTSHIFT_PORT`          | `4747`          | the port on `127.0.0.1`, from 1024 to 65535                                    |
| `NIGHTSHIFT_HOME`          | `~/.nightshift` | the data folder. The database in it is `nightshift.db`                         |
| `NIGHTSHIFT_TRACES_PORT`   | none            | send traces to the collector on this port of `127.0.0.1`, from 1024 to 65535   |
| `NIGHTSHIFT_DEVTOOLS_PORT` | none            | send traces to Effect DevTools on this port of `127.0.0.1`, from 1024 to 65535 |

## See what happened

Each command and each request to the server can be a trace: the steps it took, how long each took, and which failed. [Jaeger](https://www.jaegertracing.io) keeps the traces, and [Grafana](https://grafana.com) draws how often each operation ran, how often it failed and how long it took. This takes about five minutes, not counting the first download of the images. Besides Bun you need [Docker](https://docs.docker.com/get-started/get-docker/) with Compose v2, running. Run `bun install` once, then run the commands in the root of the repository, in one terminal.

Start Jaeger, Prometheus and Grafana. The first start downloads their images.

```sh
bun run traces:start
```

It ends with the address of the dashboard and the address of Jaeger. Start the containers before the server: a server whose send failed drops its traces for the next minute.

Make a folder for this trial and a brief, and switch the export on. The server and the command each need the setting.

```sh
demo="$(mktemp -d)"
export NIGHTSHIFT_HOME="$demo/data"
export NIGHTSHIFT_TRACES_PORT=4318
printf '# Goal\nExport the list of books as a CSV file.\n\n# Done when\nThe file has one row for each book.\n' > "$demo/brief.md"
```

Start the server. Go on when it says `Listening on`.

```sh
apps/cli/src/main.ts serve &
server=$!
```

Send the brief. It prints `1`.

```sh
apps/cli/src/main.ts run create "$demo/brief.md"
```

Now look at it:

1. Open Jaeger at <http://127.0.0.1:16686>. Choose the service `nightshift` and the span name `Cli.create`, press **Find Traces** and open the trace. It goes from the command over HTTP to the server, to the store and to each SQL statement.
2. Open the dashboard at <http://127.0.0.1:4748/d/nightshift>. It shows the commands. It does not refresh by itself, so press its refresh button after a few seconds.
3. On **Duration, 95th percentile**, click a diamond, then **Open the trace in Jaeger**. A diamond is one operation. After several commands only some have one, and Jaeger has them all.

The two panels that count operations and failures can show a command up to a minute later.

Stop the server, remove the trial folder and stop the containers:

```sh
kill $server
unset NIGHTSHIFT_HOME NIGHTSHIFT_TRACES_PORT
rm -r "$demo"
bun run traces:stop
```

`traces:stop` keeps the traces and the dashboard's numbers, each for 7 days. `bun run traces:remove` deletes them all, also those of earlier work and of other clones of this repository, which share them.

### When nothing appears

- Both the server and the command need `NIGHTSHIFT_TRACES_PORT`. With one of them alone, a trace has one half.
- A send that fails says nothing. A server whose send failed drops its traces for a minute, so wait and send again.
- The containers stay stopped after a restart of the computer or of Docker. Run `bun run traces:start` again. The data is kept.
- When a command says `Nightshift failed for a reason nobody foresaw.`, or the server logs `A request failed for a reason nobody foresaw.`, the cause is in `failures.log` in the data folder.

### Effect DevTools

For work on Nightshift itself, the same traces can go to Effect DevTools. Start the server of the Effect Dev Tools extension of your editor, which listens on port 34437, and set `NIGHTSHIFT_DEVTOOLS_PORT=34437` for the server and the command. When nothing answers on the port, each command takes up to a second longer, and a server keeps in memory what it could not send. **Unchecked:** nobody has tried this with the extension.

## How work moves

This is the design. Of it, only keeping the brief and messages of a run is built.

1. You describe what you want to the lead, the main agent you talk to. It writes the plan and splits it into small units.
2. The server gives units to agents on your computers. Independent units run side by side.
3. Other agents review each unit without seeing the author's explanation. Problems go back to the author.
4. Nightshift starts the whole application, uses the new feature in a browser, and saves a recording.
5. A person approves the merge. Changes in sensitive code wait for the owner of that code.

A team shares one set of workflows and rules. Each project uses an exact version of them and adds its own commands and sensitive areas.

## Documents

| Read                         | To find out                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| [Product](docs/PRODUCT.md)   | who it is for, what changes in a working day, what is in the first version, and what is undecided |
| [Design](docs/DESIGN.md)     | what runs today, the parts, states, configuration, browser proof, and build order                 |
| [Security](docs/SECURITY.md) | what protects the server that exists, what the full server will enforce, and the known gaps       |

The documents mark each statement that matters as one of these:

- **Decided**: the owner of the project said so.
- **Proposed**: the current plan, open to change.
- **Unchecked**: an assumption that nobody has tried yet.

## Work on it

Install [Bun](https://bun.sh), then run `bun install` once. It also sets up the Git hooks. `bun run check` runs the same checks as CI. [AGENTS.md](AGENTS.md) holds the rules for changes.
