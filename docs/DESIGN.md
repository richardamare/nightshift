# Design

This document explains how Nightshift is meant to work and why. Unless a sentence says **Decided**, read it as **Proposed**. [What runs today](#what-runs-today) is the exception: it says what the code does. [Product](PRODUCT.md) covers the reasons for building it, and [Security](SECURITY.md) covers what protects the code.

## Three parts

| Part       | Runs on                        | Job                                                                                                                         |
| ---------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| **Server** | one computer that is always on | Owns all state. Decides what may run next, counts limits, holds the gates, and merges.                                      |
| **Runner** | each person's computer         | Connects out to the server, takes work, starts agents through T3 Code, runs checks, and reports results.                    |
| **Lead**   | an agent conversation          | Talks to the owner, writes the plan and the unit specs, and answers questions from agents. It does not start agents itself. |

The split puts each decision where it can be trusted. The server decides what can be checked by rule. The lead decides what needs judgement, such as how to cut the work. A person decides what cannot be undone.

**Decided:** TypeScript, Bun, and Effect 4. T3 Code starts the agents. The server is a separate application and does not change T3 Code.

**Decided**, for how it is built:

- The work goes step by step instead of one first version at once. [Build order](#build-order) holds the steps.
- One application, `apps/cli`, and no packages yet.
- Effect, imported with `import * as`.
- Bun for everything.
- Strict oxlint and oxfmt.
- Drizzle, with transactions, for the database and its migrations.
- Nightshift uses OpenTelemetry and Jaeger.

## Words and states

| Thing    | What it is                                     | States                                                                  |
| -------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| Run      | one goal in one project                        | draft → auditing → plan_gate → active ⇄ waiting → done, or cancelled    |
| Brief    | the text that asks for a run, kept as written  | none                                                                    |
| Section  | the text of a brief under one of six headings  | none                                                                    |
| Message  | text a person adds to a run, never blank       | none                                                                    |
| Event    | something that happened to a run               | none                                                                    |
| Part     | a group of units that becomes one pull request | pending → building → reviewing → proving → pr_open → merged, or dropped |
| Unit     | one small change with its own spec             | draft → ready → running ⇄ blocked → integrated, or dropped              |
| Step     | one stage of a unit or part                    | pending → running → passed, failed, or skipped                          |
| Attempt  | one agent working on one step                  | live → result, question, failed, lost, or cancelled                     |
| Gate     | a decision only a person can make              | open → approved or returned                                             |
| Question | something an agent could not decide            | open → answered or withdrawn                                            |

A brief is Markdown. Its sections are `Goal` and `Done when`, which are required, and `Owner said`, `Read first`, `Limits` and `Report`. A brief is accepted when each required section has text. A message is kept with the time it was saved. There are two events, `RunCreated` with the brief and the first line of its goal, and `MessageAdded` with the text of a message, and a run is what its events add up to.

These rules hold in every state:

- A step has at most one live attempt.
- **Failed** means that the agent did not manage. **Lost** means that the machine went away. A lost attempt does not count against the unit.
- When the server cannot reach T3 Code, the agent may still be alive. The step stays held until its runner knows.
- Rework adds a new step. It never rewrites an old one.
- An approval belongs to one commit. A new commit needs a new approval.
- A gate never approves itself because time passed.
- An agent that changed nothing cannot pass a step that needs a change.

## What runs today

One application, `apps/cli`, is both the server and the commands. It keeps the brief and messages of a run, and no agent runs. The [README](../README.md#try-it) shows it.

- `nightshift serve` listens on `127.0.0.1` and keeps everything in `nightshift.db` in the data folder.
- `nightshift run create`, `message`, `show` and `list` send to the server and read back.
- The commands connect to the server directly: they ignore a proxy that the environment names and follow no redirect.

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

### Traces

Nothing exports a trace yet. The names are ready: the operations of the commands, the client, the server and the store each have a span, and one `nightshift run` command is one trace, from the command through HTTP to the SQL statement.

What an exporter takes from a span, which is its name, attributes, events and the message of its error, holds no text of a brief or message and no file path, and neither does a log line. A trace does hold the address of the server with its port, which Effect's own HTTP spans add.

Two gaps are left for the step that brings traces. A failure nobody foresaw prints one sentence and leaves its cause nowhere. And inside the server, such a failure ends the spans of the store, of the check of a brief and of SQL with its own message, which could hold anything, a text or a path included.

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

The API is typed with Effect HttpApi. People, leads, and runners have separate tokens with separate rights. [Security](SECURITY.md#who-may-do-what) lists them. An agent has no token. It answers through the result of its T3 Code run.

## Choices and reasons

**A server, not a skill or a script.** A skill lives inside one conversation and ends with it. It also cannot refuse a merge. **Decided.**

**SQLite.** There is one server process, so counting the limits and taking the next unit fit in one transaction. Two runners cannot both take the last slot. There is one database to back up. PostgreSQL becomes the better choice when a second server process is needed.

**Our own state machine, not `effect/workflow`.** In a trial on version 4.2.2, a run waiting at a gate picked up a newer workflow definition after an update. That breaks the rule that a run keeps its configuration. The modules are also marked unstable, and we would still need our own tables for everything people see.

**Runners connect out.** Laptops change networks and sleep. The server never needs to reach into one, and each subscription login stays on its owner's computer.

**The server publishes, agents do not.** An agent works in a clone without a remote. The runner pushes from a separate copy after the server allows it.

## Where the ideas come from

- The way of working comes from daily use of the third-party `durable-tasks` plugin. Nightshift takes only the process. No licence file was found in that repository, so do not copy its code or prompts.
- Warp's public factory specification inspired versioned workflows, stages with conditions, named parameters, and batched questions. Nightshift differs in one main point: its gates are enforced by the server, and a project cannot remove them.

## Build order

A step here is an increment of Nightshift, not the Step of a run in [Words and states](#words-and-states). Each step can be proven alone. The proofs A to D are in [Product](PRODUCT.md#when-the-first-version-is-done).

| #   | Step                                                                       | Proven by                                                            |
| --- | -------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | **A server that keeps briefs**, which [runs today](#what-runs-today)       | every message it said it saved is there after the server is killed   |
| 2   | **Traces, logs and devtools with Jaeger**                                  | one command seen as one trace in Jaeger                              |
| 3   | **Core**: the other tables, allowed moves, their API, and a pretend runner | every allowed and refused move, and a restart in the middle of a run |
| 4   | **Runner**: clones, branches, T3 Code                                      | proof B with pretend agents                                          |
| 5   | **Configuration**: team repository, versions, parameters, locks            | the configuration half of proof D                                    |
| 6   | **Parallel work and limits**                                               | proof A with pretend agents                                          |
| 7   | **People, sensitive areas, and gates**                                     | proof C, and the rest of proof D                                     |
| 8   | **Browser proof**                                                          | a small application where a broken feature is refused                |
| 9   | **Pull requests**: open, watch, merge                                      | a pretend Git host, then a private test repository                   |
| 10  | **Lead commands, waiting list, and notifications**                         | proofs A to D with real agents on two computers                      |

For every rule that protects something, a test removes the rule once and must fail.

## What could sink this

1. **T3 Code may not do what we need.** Unchecked: running an agent in a folder we choose, continuing its conversation, cancelling it, and telling a usage limit from a failure. The runner step starts with this check, because a no changes the runner's design.
2. **It is a lot of work before it helps.** In this order, daily work gets better only after step 10. The current way of working stays in use until then. Each step can be tried when it is done, and which part of the day should improve first can still change the order.
3. **Paths miss some risk.** A change can break sign-in without touching a sign-in file. Only a reviewer catches that.
