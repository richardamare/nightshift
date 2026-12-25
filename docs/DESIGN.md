# Design

This document explains how Nightshift is meant to work and why. Unless a sentence says **Decided**, read it as **Proposed**. [What runs today](#what-runs-today) is the exception: it says what the code does. [Product](PRODUCT.md) covers the reasons for building it, and [Security](SECURITY.md) covers what protects the code.

## Three parts

| Part       | Runs on                        | Job                                                                                                                         |
| ---------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| **Server** | one computer that is always on | Owns all state. Decides what may run next, counts limits, holds the gates, and merges.                                      |
| **Runner** | where the sessions run         | Takes work from the server, starts agents, runs checks, and reports results.                                                |
| **Lead**   | an agent conversation          | Talks to the owner, writes the plan and the unit specs, and answers questions from agents. It does not start agents itself. |

The split puts each decision where it can be trusted. The server decides what can be checked by rule. The lead decides what needs judgement, such as how to cut the work. A person decides what cannot be undone.

**Decided:**

- TypeScript, Bun, and Effect 4.
- Nightshift starts agents itself. T3 Code is the model for the behaviour, mainly for connecting agents and for SSH. The code is Nightshift's own, neither a fork nor a copy.
- The application for people is an ordinary web page made of HTML, in TypeScript and Effect like everything else.
- An agent uses the subscription of the person who started it. A person signs in inside the agent's own program, and Nightshift never receives or stores that sign-in.

**Proposed:** where a session runs is a replaceable part: this computer, another one over SSH, or a container in the cloud. The rules about gates, review and proof are the same wherever it runs.

**Decided**, for how it is built:

- The work goes step by step instead of one first version at once. [Build order](#build-order) holds the steps.
- One application, `apps/cli`, and no packages yet.
- Effect, imported with `import * as`.
- Bun for everything.
- Strict oxlint and oxfmt.
- Drizzle, with transactions, for the database and its migrations.
- Nightshift uses OpenTelemetry and Jaeger.
- Statistics of the operation come from Jaeger, Prometheus and Grafana, not from code of Nightshift's own.
- The three run in containers on one computer. Kubernetes comes later, with a shared server or agents in the cloud.

## Words and states

| Thing     | What it is                                                    | States                                                                  |
| --------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Run       | one goal in one project                                       | draft → auditing → plan_gate → active ⇄ waiting → done, or cancelled    |
| Brief     | the text that asks for a run, kept as written                 | none                                                                    |
| Section   | the text of a brief under one of six headings                 | none                                                                    |
| Message   | text a person adds to a run, never blank                      | none                                                                    |
| Event     | something that happened to a run                              | none                                                                    |
| Part      | a group of units that becomes one pull request                | pending → building → reviewing → proving → pr_open → merged, or dropped |
| Unit      | one small change with its own spec                            | draft → ready → running ⇄ blocked → integrated, or dropped              |
| Step      | one stage of a unit or part                                   | pending → running → passed, failed, or skipped                          |
| Attempt   | one agent working on one step                                 | live → result, question, failed, lost, or cancelled                     |
| Gate      | a decision only a person can make                             | open → approved or returned                                             |
| Question  | something an agent could not decide                           | open → answered or withdrawn                                            |
| Session   | an agent's program at work, in one place                      | none                                                                    |
| Span      | one step of a trace, with its name and times                  | none                                                                    |
| Trace     | the spans of one operation from start to end                  | none                                                                    |
| Collector | what takes the traces on a port of this computer, Jaeger here | none                                                                    |

A brief is Markdown. Its sections are `Goal` and `Done when`, which are required, and `Owner said`, `Read first`, `Limits` and `Report`. A brief is accepted when each required section has text. A message is kept with the time it was saved. There are two events, `RunCreated` with the brief and the first line of its goal, and `MessageAdded` with the text of a message, and a run is what its events add up to.

These rules hold in every state:

- A step has at most one live attempt.
- **Failed** means that the agent did not manage. **Lost** means that the machine went away. A lost attempt does not count against the unit.
- When the server cannot reach a runner, its agent may still be alive. The step stays held until the runner answers.
- Rework adds a new step. It never rewrites an old one.
- An approval belongs to one commit. A new commit needs a new approval.
- A gate never approves itself because time passed.
- An agent that changed nothing cannot pass a step that needs a change.

## What runs today

One application, `apps/cli`, is both the server and the commands. It keeps the brief and messages of a run, and no agent runs. The [README](../README.md#try-it) shows it.

- `nightshift serve` listens on `127.0.0.1` and keeps everything in `nightshift.db` in the data folder.
- `nightshift run create`, `message`, `show` and `list` send to the server and read back.
- The commands connect to the server directly: they ignore a proxy that the environment names and follow no redirect.
- With a setting, the commands and the server send [traces](#traces). `bun run traces:start` starts what shows them.

### Storage

Runs and messages are in one table of SQLite, `events`. A run is the row of its creation and the rows of its messages. The row of a creation also holds the first line of the goal, so the list of runs reads no brief. A `runs` table comes with the first state that changes. The table holds what happened to a run and when, not yet who did it or why. It refuses an `UPDATE` and a `DELETE`.

- A save is one transaction, and the server answers after its commit.
- The database is opened with `synchronous = FULL` and `fullfsync`, which ask SQLite to have a commit on the disk before it ends. This is configured and read back, not tested with a real power loss.
- While another program holds the write lock of the database, a save waits up to 5 s and then fails, and nothing of it is kept. SQLite is called synchronously, so the whole server waits with it.
- A start takes the write lock for the migrations. It waits up to 5 s while another program holds the database, and then refuses.
- Nothing stops two servers on different ports from using one data folder. A save takes the write lock before it reads, so two runs do not get one id.
- A text made to be slow can hold up the server for seconds while it is checked.
- SQLite keeps `nightshift.db-wal` and `nightshift.db-shm` beside the database file. A copy of `nightshift.db` alone can miss what was saved last.

[Drizzle](https://orm.drizzle.team) reads and writes the table. Its version is a release candidate, because the stable version has no driver for Effect 4. Of `apps/cli/src` only `store` imports it, and a lint rule holds that.

### When something goes wrong

- When the server dies between saving and answering, or no answer comes in 30 s, a command that sends something says that it may be saved, and to look before sending it again. It does not try again by itself.
- **Proposed:** before an agent or a runner sends messages by itself, each message needs a key, so that sending it twice saves it once.
- A reader that stops early, as in `nightshift run show 1 | head`, ends the command quietly.
- A failure nobody foresaw prints one sentence, `Nightshift failed for a reason nobody foresaw.` The server answers such a failure with a 500. Its cause goes to `failures.log` in the data folder, once, with the time and, where there is one, the id of the trace. Without a setting, no collector holds that trace. The file is made readable by its owner only, has no limit of size and is never sent. It can hold a text or a path. When it cannot be written, nothing more happens.

### Traces

The operations of the commands, the client, the server and the store each have a span. One `nightshift run` command is one trace, from the command through HTTP and the store to the SQL statement, when both the command and the server send. Opening the database is one span, `Database.open`. A log line written inside a span is an event of that span.

Nothing is sent without a setting, and then nothing that sends is built.

| Setting                    | Sends to                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `NIGHTSHIFT_TRACES_PORT`   | the collector on this port of `127.0.0.1`, as OTLP over HTTP with JSON                    |
| `NIGHTSHIFT_DEVTOOLS_PORT` | Effect DevTools on this port of `127.0.0.1`. **Unchecked:** not tried with the extension. |

A setting is a port and not an address, so no value of it sends to another computer. The export connects directly, as the commands do.

- Spans that ended are sent each second. A send is tried once and waits 5 s for its answer, and the end of a program waits 300 ms for it at most.
- A send that fails says nothing. The program then drops its spans for a minute, so a server that was running before the collector can be silent for that long. Each command is a new program.
- A span is sent when it ends. `kill -9` loses what was not sent yet.
- DevTools is for development. When nothing answers on its port, each start waits up to a second, and a long-running server keeps in memory what it could not send.

What leaves is decided in one place, `telemetry/Cut.ts`, before anything that sends gets a span:

- The name of a span or log line, which is a fixed word of the code. A span of a request is named by its method, and the command's also by the route, such as `POST /runs`.
- The attributes on the list in that file, such as the id of a run, a size in bytes, the route, the status and the text of an SQL statement with placeholders for its values.
- Of a failure, its tag or name alone, such as `RunNotFound` or `TypeError`. No message, stack trace or value.
- `service.name`, the version of Nightshift and what Effect says of itself as the library that sends. No host name, user name or variable of the environment.

So what is sent holds no text of a brief or message and no path of a file. One attribute holds words that Nightshift does not write: `reason`, of the log line `The store failed.`, is SQLite's own message, or a fixed sentence where SQLite gave none. SQLite's message named no path in any case tried.

`bun run traces:start` starts three containers from `observability/`, with images pinned by digest. Jaeger takes the traces, keeps them for 7 days and counts operations, failures and durations from them with its `span_metrics` connector. Prometheus keeps those numbers for 7 days, and Grafana draws them on one dashboard. A diamond on the duration graph is one trace and links to it in Jaeger. Nightshift has no metrics code of its own. `bun run traces:stop` keeps the data, and `bun run traces:remove` deletes it.

Known limits:

- After a stop and a start of the containers within minutes, the first run of an operation can lack its point of duration.
- Grafana calls two settings we use deprecated, so a newer image of it needs a look.

## The path of a change

1. **Plan.** The lead writes the brief, the parts, and a spec for each unit. It proposes a level.
2. **Audit.** Another agent checks the plan against the real code.
3. **Approve the plan.** The project says whether this happens for every run or only for critical ones.
4. **Build.** Each unit goes through implement, review, fix, and verify again. Units that do not depend on each other run side by side.
5. **Review the part.** Two reviewers read the whole pull request, one for bugs and one for abuse.
6. **Prove.** The feature is used in the running application.
7. **Merge.** The server merges the reviewed commit after CI passes and a person approves.

Reviewers get the spec and the diff. They do not get the author's explanation, because it steers them. A fix goes back to the conversation that wrote the change, because that agent already knows the code.

### Levels

| Level    | Reviewers of a unit                | Extra                                                           |
| -------- | ---------------------------------- | --------------------------------------------------------------- |
| small    | verifier                           | skips the plan audit and the review of the part                 |
| standard | verifier                           | the full path                                                   |
| critical | verifier, architect, and adversary | the owner of the sensitive area approves the plan and the merge |

The lead proposes a level. The server can raise it when the diff touches a sensitive area. Nothing lowers it.

## Proving a feature in the browser

**Decided:** Nightshift starts the whole application and tests the change like a person would, preferably with Playwright. **Unchecked:** nobody has tried the procedure below.

1. The runner starts its own copy of the application with its own ports and database.
2. An agent uses the new feature in the browser and saves its steps as a Playwright scenario.
3. The runner plays the scenario on the old version. It must fail at the check of the new behaviour. A failure to start does not count.
4. The runner plays it three times on the new version. All three must pass.
5. The runner plays all older scenarios on the new version. They must pass.
6. The runner stores the video, trace, and screenshots with the commit, and stops the application even after a failure.

The runner plays the scenarios because the agent that wrote the change should not report its own success. A change with no new behaviour, such as a refactoring, skips steps 2 to 4.

Two things usually block this kind of test at night: a sign-in that needs a person, and a model that answers differently each time. The local copy therefore uses test accounts from a stand-in sign-in service and a model with scripted answers. Real sign-in and a real model are tested separately before a release.

## Configuration

**Decided:** configuration is YAML, in English, shared by the team. The keys and file layout below are proposed.

The team has one Git repository:

```text
workflows/feature.yaml
roles/reviewer.md
releases/1.0.0.md
```

Each project has a small folder:

```text
.nightshift/project.yaml      which workflow version, which commands
.nightshift/sensitive.yaml    which code needs more care
.nightshift/verify.yaml       how to start, prove, and stop the application
```

A project file can be this short:

```yaml
extends: team/feature@1.0.0
repository: { remote: git.example.com/shop/orders, base: master }
checks:
  quick: pnpm run check
  full: pnpm test
host_checks: required
max_units_at_once: 2
resources:
  local_stack: machine # one at a time on each computer
  deploy: project # one at a time in the whole project
```

The team workflow says what agents may do:

```yaml
name: feature
version: 1.0.0
permissions:
  alone: [write_code, write_tests, fix_findings, open_draft_pull_request]
  ask_lead: [change_scope, add_dependency, change_public_contract]
  ask_approver: [change_schema, deploy, release, delete_data, spend_money, message_people, break_compatibility]
  never: [print_secrets]
  anything_else: ask_lead
escalate: [lead, approver]
locked: [permissions.never, permissions.ask_approver]
```

[Security](SECURITY.md#sensitive-code) shows the file for sensitive code.

### Rules for sharing

- A project names an exact version. It takes a new version through a reviewed change in its own repository.
- A run saves its complete configuration when it starts. Later releases do not touch it.
- Sensitive areas are the exception. The server reads them from the current base branch, so a team can tighten them for a run in progress.
- A project can fill in declared parameters and make permissions stricter. It cannot remove a gate, a review, or a locked entry.
- The server refuses unknown keys and rules that nothing can enforce or check. A misspelled rule must not look like a working one.

## Storage and API

The server keeps everything in one SQLite database. The tables fall into five groups, of which [the server that runs today](#storage) has `events` alone:

| Group               | Tables                                                                               |
| ------------------- | ------------------------------------------------------------------------------------ |
| People              | `people`, `devices`, `teams`, `memberships`, `owner_groups`                          |
| Setup               | `projects`, `releases`, `runners`                                                    |
| Work                | `runs`, `parts`, `units`, `unit_deps`, `steps`, `attempts`, `holds`, `pull_requests` |
| Decisions and proof | `gates`, `questions`, `findings`, `evidence`, `touched_areas`                        |
| Memory              | `notes`, `knowledge`, `events`                                                       |

`events` only grows. It answers who did what, when, and why.

The API is typed with Effect HttpApi. People, leads, and runners have separate tokens with separate rights. [Security](SECURITY.md#who-may-do-what) lists them. An agent has no token. It answers through the result of its session.

## Choices and reasons

**A server, not a skill or a script.** A skill lives inside one conversation and ends with it. It also cannot refuse a merge. **Decided.**

**SQLite.** There is one server process, so counting the limits and taking the next unit fit in one transaction. Two runners cannot both take the last slot. There is one database to back up. PostgreSQL becomes the better choice when a second server process is needed.

**Our own state machine, not `effect/workflow`.** In a trial on version 4.2.2, a run waiting at a gate picked up a newer workflow definition after an update. That breaks the rule that a run keeps its configuration. The modules are also marked unstable, and we would still need our own tables for everything people see.

**Reaching another computer.** Laptops change networks and sleep, so a runner that connects out to the server is the plan for them. The same on another Mac over SSH is a step of the [build order](#build-order). Which side connects then is undecided.

**The server publishes, agents do not.** An agent works in a clone without a remote. The runner pushes from a separate copy after the server allows it.

## Where the ideas come from

- The way of working comes from daily use of the third-party `durable-tasks` plugin. Nightshift takes only the process. No licence file was found in that repository, so do not copy its code or prompts.
- **Decided:** T3 Code is the model for how Nightshift connects agents and works over SSH. No code of it is forked or copied.
- Warp's public factory specification inspired versioned workflows, stages with conditions, named parameters, and batched questions. Nightshift differs in one main point: its gates are enforced by the server, and a project cannot remove them.

## Build order

A step here is an increment of Nightshift, not the Step of a run in [Words and states](#words-and-states). Each step can be proven alone. The proofs A to D are in [Product](PRODUCT.md#when-the-first-version-is-done).

**Proposed:** the order after step 2.

| #   | Step                                                                                   | Proven by                                                          |
| --- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | **A server that keeps briefs**, which [runs today](#what-runs-today)                   | every message it said it saved is there after the server is killed |
| 2   | **Traces, logs and devtools with Jaeger**, and a dashboard, which [run today](#traces) | one command seen as one trace in Jaeger and on the dashboard       |
| 3   | **Claude Code and Codex**, started by Nightshift on one Mac                            | each does a task that Nightshift gave it                           |
| 4   | **Another Mac**: the same over SSH                                                     | the same task on the other Mac                                     |
| 5   | **Agents in the cloud**, one container for each session                                | a session does its task in a container of its own                  |
| 6   | **Other agents** through the ACP protocol                                              | an agent that speaks ACP does a task                               |
| 7   | **A web page** that starts with everything that waits for a person                     | a person sees there what waits and answers it                      |

The design needs these too. Where they stand in the order is undecided.

| Piece                                                                      | Proven by                                                            |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **Core**: the other tables, allowed moves, their API, and a pretend runner | every allowed and refused move, and a restart in the middle of a run |
| **Runner**: clones and branches                                            | proof B with pretend agents                                          |
| **Configuration**: team repository, versions, parameters, locks            | the configuration half of proof D                                    |
| **Parallel work and limits**                                               | proof A with pretend agents                                          |
| **People, sensitive areas, and gates**                                     | proof C, and the rest of proof D                                     |
| **Browser proof**                                                          | a small application where a broken feature is refused                |
| **Pull requests**: open, watch, merge                                      | a pretend Git host, then a private test repository                   |
| **Lead commands and notifications**                                        | proofs A to D with real agents on two computers                      |

For every rule that protects something, a test removes the rule once and must fail.

## What could sink this

1. **Starting agents ourselves may not work as we need.** Unchecked: running an agent in a folder we choose, continuing its conversation, cancelling it, and telling a usage limit from a failure. Step 3 starts with this check, because a no changes the design of the runner.
2. **It is a lot of work before it helps.** Daily work gets better only when gates, review and pull requests are built too, and their place in the order is open. The current way of working stays in use until then. Each step can be tried when it is done, and which part of the day should improve first can still change the order.
3. **Paths miss some risk.** A change can break sign-in without touching a sign-in file. Only a reviewer catches that.
